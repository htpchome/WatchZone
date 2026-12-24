import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  ACCORDION_ITEM_TAG,
  ACCORDION_TAG,
  ACCORDION_TOGGLE_EVENT,
  ARCHIVE_FOLDERS_PANEL_TAG,
  INTEGRATION_ID,
} from "../../../core/constants";
import type { HomeAssistant } from "../../../core/home-assistant";
import { localizeAdditionalCatalog } from "../../../core/localization";
import archiveEnglish from "../../../locales/administration/archive-folders.en.json";
import adminEnglish from "../../../locales/administration/en.json";
import type { AccordionToggleDetail } from "../../../ui/accordion";
import "../../../ui/accordion";
import { administrationButtonStyles } from "../button.styles";
import { removalDialogStyles } from "../removal-dialog.styles";
import { archiveFolderStyles } from "./panel.styles";

const accordion = unsafeStatic(ACCORDION_TAG);
const accordionItem = unsafeStatic(ACCORDION_ITEM_TAG);
const accordionToggle = unsafeStatic(ACCORDION_TOGGLE_EVENT);
const localSource = "media-source://media_source";
const localRoot = localSource + "/";
const qualities = ["low", "high"] as const;
type Quality = (typeof qualities)[number];
type Folders = Partial<Record<Quality, string>>;
type Mode = "automatic" | "manual";

interface CameraFolders {
  readonly entity_id: string;
  readonly catalog: {
    readonly recording_format: string;
    readonly source: string | null;
    readonly camera: string | null;
    readonly native: Folders;
  } | null;
  readonly mode: Mode;
  readonly folders: Folders;
}

interface MediaFolder {
  readonly title: string;
  readonly media_content_id: string;
  readonly can_expand: boolean;
  readonly children?: readonly MediaFolder[];
}

const folderId = (folder: MediaFolder) =>
  folder.media_content_id.replace(/\/\.$/u, "");

class ArchiveFoldersPanel extends LitElement {
  static properties = {
    hass: { attribute: false },
    entryId: { attribute: false },
    _cameras: { state: true },
    _entityId: { state: true },
    _mode: { state: true },
    _folders: { state: true },
    _busy: { state: true },
    _status: { state: true },
    _quality: { state: true },
    _trail: { state: true },
    _media: { state: true },
    _browsing: { state: true },
    _browseFailed: { state: true },
  };

  static styles = [
    administrationButtonStyles,
    removalDialogStyles,
    archiveFolderStyles,
  ];

  hass?: HomeAssistant;
  entryId = "";
  private _cameras: readonly CameraFolders[] = [];
  private _entityId = "";
  private _mode: Mode = "automatic";
  private _folders: Folders = {};
  private _busy = false;
  private _status: "saved" | "load_failed" | "save_failed" | undefined;
  private _quality?: Quality;
  private _trail: readonly MediaFolder[] = [];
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
    if (
      changed.has("entryId") ||
      (!this._cameras.length && changed.has("hass") && !changed.get("hass"))
    ) {
      void this._load();
    }
  }

  private async _load(entityId?: string): Promise<void> {
    if (!this.hass || !this.entryId || this._busy) return;
    this._busy = true;
    this._status = undefined;
    try {
      const cameras = await this.hass.callWS<CameraFolders[]>({
        type: `${INTEGRATION_ID}/archive_folders`,
        entry_id: this.entryId,
        ...(entityId
          ? { entity_id: entityId, mode: this._mode, folders: this._folders }
          : {}),
      });
      this._cameras = cameras.sort((a, b) =>
        this._cameraName(a.entity_id).localeCompare(
          this._cameraName(b.entity_id),
        ),
      );
      this._selectCamera(this._entityId);
      if (entityId) this._status = "saved";
    } catch {
      this._status = entityId ? "save_failed" : "load_failed";
    } finally {
      this._busy = false;
    }
  }

  private _cameraName(entityId: string): string {
    return this.hass?.states[entityId]?.attributes.friendly_name ?? entityId;
  }

  private _selectCamera(entityId: string): void {
    const camera = this._cameras.find((item) => item.entity_id === entityId);
    this._status = undefined;
    this._entityId = camera?.entity_id ?? "";
    this._mode = camera?.mode ?? "automatic";
    this._folders = { ...camera?.folders };
  }

  private async _openBrowser(quality: Quality): Promise<void> {
    this._quality = quality;
    await this.updateComplete;
    this.renderRoot.querySelector("dialog")?.showModal();
    void this._browse([]);
  }

  private _resetBrowser(): void {
    this._browseGeneration++;
    this._quality = undefined;
    this._trail = [];
    this._media = undefined;
    this._browsing = false;
    this._browseFailed = false;
  }

  private _selectFolder(quality: Quality, folder?: string): void {
    const folders = { ...this._folders };
    if (folder) folders[quality] = folder;
    else delete folders[quality];
    this._folders = folders;
    this._status = undefined;
  }

  private async _browse(
    trail: readonly MediaFolder[],
    native?: string,
  ): Promise<void> {
    const generation = ++this._browseGeneration;
    this._trail = trail;
    this._browseFailed = false;
    const folder = trail.at(-1);
    if (folder && folderId(folder) === native) {
      this._media = folder;
      this._browsing = false;
      return;
    }
    this._browsing = true;
    this._media = undefined;
    try {
      const media = await this.hass?.callWS<MediaFolder>({
        type: "media_source/browse_media",
        ...(folder ? { media_content_id: folderId(folder) } : {}),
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
    return html`<section aria-label=${t("archive_folders.title")}>
      <h2>${t("archive_folders.title")}</h2>
      <p class="guidance">${t("archive_folders.description")}</p>
      ${this._busy ? html`<p role="status">${t("administration.loading")}</p>` : nothing}
      ${
        this._status
          ? html`<p role=${this._status === "saved" ? "status" : "alert"}>
              ${t(`archive_folders.${this._status}`)}
            </p>`
          : nothing
      }
      ${
        this._status === "load_failed"
          ? html`<button class="wzc-button" @click=${() => this._load()}>
              ${t("administration.retry")}
            </button>`
          : nothing
      }
      ${
        this._cameras.length
          ? staticHtml`<${accordion} .initialOpen=${this._entityId} @${accordionToggle}=${this._onCameraToggle}>
              ${repeat(
                this._cameras,
                (camera) => camera.entity_id,
                (camera) =>
                  staticHtml`<${accordionItem}
                  item-key=${camera.entity_id}
                  .heading=${this._cameraName(camera.entity_id)}
                  .subtitle=${camera.entity_id}
                  .summaryText=${t(`archive_folders.${camera.mode}`)}
                  .disabled=${this._busy}>
                  ${this._entityId === camera.entity_id ? this._renderSettings(camera) : nothing}
                </${accordionItem}>`,
              )}
            </${accordion}>`
          : !this._busy && !this._status
            ? html`<p>${t("archive_folders.empty")}</p>`
            : nothing
      }
    </section>`;
  }

  private readonly _onCameraToggle = ({
    detail,
  }: CustomEvent<AccordionToggleDetail>): void => {
    if (detail.open) this._selectCamera(detail.item.itemKey);
    else if (this._entityId === detail.item.itemKey) this._selectCamera("");
  };

  private _renderSettings(camera: CameraFolders) {
    const t = this._translations();
    const manual = this._mode === "manual";
    const changed =
      this._mode !== camera.mode ||
      (manual &&
        qualities.some(
          (quality) => this._folders[quality] !== camera.folders[quality],
        ));
    const duplicate = Boolean(
      this._folders.low && this._folders.low === this._folders.high,
    );
    const missing = !this._folders.low && !this._folders.high;
    return html`
      <label class="switch-row">
        <span>${t("archive_folders.assign_manually")}</span>
        <input
          type="checkbox"
          role="switch"
          .checked=${manual}
          ?disabled=${this._busy || (!camera.catalog && !manual)}
          @change=${(event: Event) => {
            this._mode = (event.target as HTMLInputElement).checked
              ? "manual"
              : "automatic";
            if (!this._folders.low && !this._folders.high)
              this._folders = { ...camera.folders };
            this._status = undefined;
          }}
        />
      </label>
      <p class="help">
        ${t(
          manual
            ? "archive_folders.manual_hint"
            : camera.catalog?.source
              ? "archive_folders.automatic_hint"
              : "archive_folders.no_automatic_source",
        )}
      </p>
      ${
        camera.catalog
          ? html`<p>
              <strong
                >${t(camera.catalog.source ? "archive_folders.format" : "archive_folders.manual_format")}</strong
              >
              · ${camera.catalog.recording_format}
            </p>`
          : html`<p>${t("archive_folders.camera_unavailable")}</p>`
      }
      ${
        manual && camera.catalog
          ? html`${qualities.map((quality) => this._renderQuality(camera, quality))}
            ${duplicate ? html`<p role="alert">${t("archive_folders.duplicate")}</p>` : nothing}`
          : nothing
      }
      <div class="actions">
        <button
          class="wzc-button primary"
          ?disabled=${!changed || this._busy || (manual && (missing || duplicate || !camera.catalog))}
          @click=${() => this._load(camera.entity_id)}
        >
          ${t("administration.save")}
        </button>
        ${changed ? html`<button class="wzc-button" ?disabled=${this._busy} @click=${() => this._selectCamera(camera.entity_id)}>${t("archive_folders.cancel")}</button>` : nothing}
      </div>
      ${this._quality ? this._renderBrowser(camera, this._quality) : nothing}
    `;
  }

  private _renderQuality(camera: CameraFolders, quality: Quality) {
    const t = this._translations();
    const folder = this._folders[quality];
    return html`<fieldset ?disabled=${this._busy}>
      <legend>${t(`archive_folders.${quality}`)}</legend>
      <p class="folder-name">
        ${
          folder
            ? folder === camera.catalog?.native[quality]
              ? `${camera.catalog.recording_format} / ${t(`archive_folders.${quality}`)}`
              : folder.startsWith(localRoot)
                ? `${t("archive_folders.my_media")} / ${folder.slice(localRoot.length)}`
                : t("archive_folders.unavailable")
            : t("archive_folders.unassigned")
        }
      </p>
      <div class="actions">
        <button class="wzc-button" @click=${() => this._openBrowser(quality)}>
          ${t("archive_folders.browse")}
        </button>
        ${folder ? html`<button class="wzc-button" @click=${() => this._selectFolder(quality)}>${t("archive_folders.clear")}</button>` : nothing}
      </div>
    </fieldset>`;
  }

  private _renderBrowser(camera: CameraFolders, quality: Quality) {
    const t = this._translations();
    const catalog = camera.catalog;
    const native = catalog?.native[quality];
    const selected = this._media && folderId(this._media);
    const canSelect = Boolean(
      selected && (selected.startsWith(localRoot) || selected === native),
    );
    const folders = (this._media?.children ?? []).filter((folder) => {
      const id = folderId(folder);
      return (
        folder.can_expand &&
        id !== selected &&
        (id === localSource ||
          id.startsWith(localRoot) ||
          (native &&
            (id === catalog?.source ||
              id === catalog?.camera ||
              id === native)))
      );
    });
    return html`<dialog
      class="removal-dialog"
      aria-labelledby="archive-picker-title"
      @close=${this._resetBrowser}
    >
      <h2 id="archive-picker-title">${t("archive_folders.browser_title")}</h2>
      <p class="help">
        ${t(`archive_folders.${quality}`)} · ${t("archive_folders.local_hint")}
      </p>
      <div class="browser-path">
        ${
          this._trail.length
            ? html`<button
                class="wzc-button"
                @click=${() => this._browse(this._trail.slice(0, -1), native)}
              >
                ${t("archive_folders.up")}
              </button>`
            : nothing
        }
        <span class="folder-name"
          >${this._trail.map((folder) => folder.title).join(" / ") || this._media?.title || t("archive_folders.sources")}</span
        >
      </div>
      ${this._browsing ? html`<p role="status">${t("administration.loading")}</p>` : nothing}
      ${
        this._browseFailed
          ? html`<p role="alert">${t("archive_folders.browse_failed")}</p>
              <button
                class="wzc-button"
                @click=${() => this._browse(this._trail, native)}
              >
                ${t("administration.retry")}
              </button>`
          : nothing
      }
      ${
        folders.length
          ? html`<ul class="browser-folders">
              ${folders.map(
                (folder) =>
                  html`<li>
                    <button
                      class="folder-row"
                      @click=${() => this._browse([...this._trail, folder], native)}
                    >
                      ${folder.title}<span aria-hidden="true">›</span>
                    </button>
                  </li>`,
              )}
            </ul>`
          : this._media && !canSelect
            ? html`<p>${t("archive_folders.no_folders")}</p>`
            : nothing
      }
      <footer>
        <form method="dialog">
          <button class="wzc-button">${t("archive_folders.cancel")}</button>
        </form>
        <button
          class="wzc-button primary"
          ?disabled=${!canSelect}
          @click=${() => {
            if (!selected || !canSelect) return;
            this._selectFolder(quality, selected);
            this.renderRoot.querySelector("dialog")?.close();
          }}
        >
          ${t("archive_folders.select_folder")}
        </button>
      </footer>
    </dialog>`;
  }
}

customElements.define(ARCHIVE_FOLDERS_PANEL_TAG, ArchiveFoldersPanel);
