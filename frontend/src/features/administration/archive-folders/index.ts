import { html, LitElement, nothing, type PropertyValues } from "lit";

import {
  ARCHIVE_FOLDERS_PANEL_TAG,
  INTEGRATION_ID,
} from "../../../core/constants";
import type { HomeAssistant } from "../../../core/home-assistant";
import { localizeAdditionalCatalog } from "../../../core/localization";
import archiveEnglish from "../../../locales/administration/archive-folders.en.json";
import adminEnglish from "../../../locales/administration/en.json";
import { administrationButtonStyles } from "../button.styles";
import { archiveFolderStyles } from "./panel.styles";

const localRoot = "media-source://media_source/";
const qualities = ["low", "high"] as const;
type Quality = (typeof qualities)[number];
type Folders = Partial<Record<Quality, string>>;

interface CameraFolders {
  readonly entity_id: string;
  readonly native: Folders | null;
  readonly folders: Folders;
}

interface MediaFolder {
  readonly title: string;
  readonly media_content_id: string;
  readonly can_expand: boolean;
  readonly children?: readonly MediaFolder[];
}

class ArchiveFoldersPanel extends LitElement {
  static properties = {
    hass: { attribute: false },
    entryId: { attribute: false },
    _cameras: { state: true },
    _entityId: { state: true },
    _folders: { state: true },
    _busy: { state: true },
    _status: { state: true },
    _quality: { state: true },
    _trail: { state: true },
    _media: { state: true },
    _browsing: { state: true },
    _browseFailed: { state: true },
  };

  static styles = [administrationButtonStyles, archiveFolderStyles];

  hass?: HomeAssistant;
  entryId = "";
  private _cameras: readonly CameraFolders[] = [];
  private _entityId = "";
  private _folders: Folders = {};
  private _busy = false;
  private _status: "saved" | "load_failed" | "save_failed" | undefined;
  private _quality?: Quality;
  private _trail: readonly string[] = [];
  private _media?: MediaFolder;
  private _browsing = false;
  private _browseFailed = false;
  private _browseGeneration = 0;

  private _translations() {
    return localizeAdditionalCatalog(
      { ...adminEnglish, ...archiveEnglish },
      this.hass?.locale?.language ?? this.hass?.language,
    );
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("entryId")) void this._load();
  }

  private async _load(entityId?: string): Promise<void> {
    if (!this.hass || !this.entryId || this._busy) return;
    this._busy = true;
    this._status = undefined;
    try {
      this._cameras = await this.hass.callWS<readonly CameraFolders[]>({
        type: `${INTEGRATION_ID}/archive_folders`,
        entry_id: this.entryId,
        ...(entityId ? { entity_id: entityId, folders: this._folders } : {}),
      });
      this._selectCamera(this._entityId || this._cameras[0]?.entity_id || "");
      if (entityId) this._status = "saved";
    } catch {
      this._status = entityId ? "save_failed" : "load_failed";
    } finally {
      this._busy = false;
    }
  }

  private _selectCamera(entityId: string): void {
    const camera = this._cameras.find((item) => item.entity_id === entityId);
    this._status = undefined;
    this._entityId = camera?.entity_id ?? "";
    this._folders = { ...camera?.folders };
    this._closeBrowser();
  }

  private _closeBrowser(): void {
    this._browseGeneration++;
    this._quality = undefined;
    this._trail = [];
    this._media = undefined;
    this._browsing = false;
  }

  private _selectFolder(quality: Quality, folder?: string): void {
    const folders = { ...this._folders };
    if (folder) folders[quality] = folder;
    else delete folders[quality];
    this._folders = folders;
    this._status = undefined;
  }

  private async _browse(trail: readonly string[]): Promise<void> {
    const generation = ++this._browseGeneration;
    this._trail = trail;
    this._browsing = true;
    this._browseFailed = false;
    this._media = undefined;
    try {
      const media = await this.hass?.callWS<MediaFolder>({
        type: "media_source/browse_media",
        media_content_id: trail.at(-1) ?? localRoot,
      });
      if (generation === this._browseGeneration) this._media = media;
    } catch {
      if (generation === this._browseGeneration) this._browseFailed = true;
    } finally {
      if (generation === this._browseGeneration) this._browsing = false;
    }
  }

  protected render() {
    const t = this._translations();
    const camera = this._cameras.find(
      (item) => item.entity_id === this._entityId,
    );
    const changed = qualities.some(
      (quality) => this._folders[quality] !== camera?.folders[quality],
    );
    const duplicate = Boolean(
      this._folders.low && this._folders.low === this._folders.high,
    );
    return html` <section aria-label=${t("archive_folders.title")}>
      <h2>${t("archive_folders.title")}</h2>
      <p>${t("archive_folders.description")}</p>
      ${this._busy ? html`<p role="status">${t("administration.loading")}</p>` : nothing}
      ${
        this._status
          ? html`<p role=${this._status === "saved" ? "status" : "alert"}>
              ${t(`archive_folders.${this._status}`)}
            </p>`
          : nothing
      }
      ${this._status === "load_failed" ? html`<button class="wzc-button" @click=${() => this._load()}>${t("administration.retry")}</button>` : nothing}
      ${
        this._cameras.length
          ? html` <label>
                ${t("archive_folders.camera")}
                <select
                  .value=${this._entityId}
                  ?disabled=${this._busy}
                  @change=${(event: Event) => this._selectCamera((event.target as HTMLSelectElement).value)}
                >
                  ${this._cameras.map(
                    ({ entity_id }) =>
                      html`<option
                        value=${entity_id}
                        ?selected=${entity_id === this._entityId}
                      >
                        ${this.hass?.states[entity_id]?.attributes.friendly_name ?? entity_id}
                      </option>`,
                  )}
                </select>
              </label>
              ${
                camera
                  ? html`
                      <p>
                        ${t(camera.folders.low || camera.folders.high ? "archive_folders.manual" : "archive_folders.automatic")}
                      </p>
                      ${qualities.map((quality) => this._renderQuality(camera, quality))}
                      ${duplicate ? html`<p role="alert">${t("archive_folders.duplicate")}</p>` : nothing}
                      <button
                        class="wzc-button primary"
                        ?disabled=${!changed || duplicate || this._busy}
                        @click=${() => this._load(camera.entity_id)}
                      >
                        ${t("administration.save")}
                      </button>
                    `
                  : nothing
              }`
          : !this._busy && !this._status
            ? html`<p>${t("archive_folders.empty")}</p>`
            : nothing
      }
    </section>`;
  }

  private _renderQuality(camera: CameraFolders, quality: Quality) {
    const t = this._translations();
    const folder = this._folders[quality];
    const native = camera.native?.[quality];
    return html` <fieldset ?disabled=${this._busy}>
      <legend>${t(`archive_folders.${quality}`)}</legend>
      <p class="folder-name">
        ${
          folder
            ? folder === native
              ? t("archive_folders.camera_storage")
              : folder.startsWith(localRoot)
                ? folder.slice(localRoot.length)
                : t("archive_folders.unavailable")
            : t("archive_folders.unassigned")
        }
      </p>
      <div class="actions">
        ${
          native && native !== folder
            ? html`<button
                class="wzc-button"
                ?disabled=${this._busy}
                @click=${() => {
                  this._selectFolder(quality, native);
                  this._closeBrowser();
                }}
              >
                ${t("archive_folders.use_camera_storage")}
              </button>`
            : nothing
        }
        ${
          camera.native
            ? html`<button
                class="wzc-button"
                ?disabled=${this._busy}
                @click=${() => {
                  this._quality = quality;
                  void this._browse([]);
                }}
              >
                ${t("archive_folders.browse")}
              </button>`
            : nothing
        }
        ${
          folder
            ? html`<button
                class="wzc-button"
                ?disabled=${this._busy}
                @click=${() => this._selectFolder(quality)}
              >
                ${t("archive_folders.clear")}
              </button>`
            : nothing
        }
      </div>
      ${this._quality === quality ? this._renderBrowser(quality) : nothing}
    </fieldset>`;
  }

  private _renderBrowser(quality: Quality) {
    const t = this._translations();
    const selected = this._trail.at(-1);
    const folders = (this._media?.children ?? []).filter(
      ({ can_expand, media_content_id }) =>
        can_expand &&
        media_content_id.startsWith(localRoot) &&
        media_content_id !== selected,
    );
    return html` <div class="browser" aria-label=${t("archive_folders.browse")}>
      <div class="actions">
        ${selected ? html`<button class="wzc-button" @click=${() => this._browse(this._trail.slice(0, -1))}>${t("archive_folders.up")}</button>` : nothing}
        <button class="wzc-button" @click=${this._closeBrowser}>
          ${t("archive_folders.cancel")}
        </button>
      </div>
      <p class="folder-name">
        ${selected ? selected.slice(localRoot.length) : t("archive_folders.my_media")}
      </p>
      <p>${t("archive_folders.local_hint")}</p>
      ${this._browsing ? html`<p role="status">${t("administration.loading")}</p>` : nothing}
      ${this._browseFailed ? html`<p role="alert">${t("archive_folders.browse_failed")}</p>` : nothing}
      ${
        folders.length
          ? html`<ul>
              ${folders.map(
                (folder) =>
                  html` <li>
                    <button
                      class="wzc-button"
                      @click=${() =>
                        this._browse([
                          ...this._trail,
                          folder.media_content_id.replace(/\/\.$/u, ""),
                        ])}
                    >
                      ${folder.title}
                    </button>
                  </li>`,
              )}
            </ul>`
          : nothing
      }
      ${
        selected && this._media
          ? html`<button
              class="wzc-button primary"
              @click=${() => {
                this._selectFolder(quality, selected);
                this._closeBrowser();
              }}
            >
              ${t("archive_folders.select_folder")}
            </button>`
          : nothing
      }
    </div>`;
  }
}

customElements.define(ARCHIVE_FOLDERS_PANEL_TAG, ArchiveFoldersPanel);
