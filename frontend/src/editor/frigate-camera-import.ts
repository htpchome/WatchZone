import { html, LitElement, nothing } from "lit";

import { APP_ID } from "../core/constants";
import {
  localizeAdditionalCatalog,
  supportedLanguage,
} from "../core/localization";
import discoveryEnglish from "../locales/editor/camera-discovery-en.json";
import type { FrigateImportProgress } from "./camera-capability.controller";
import { frigateCameraImportStyles } from "./frigate-camera-import.styles";

export const EDITOR_FRIGATE_IMPORT_TAG = `${APP_ID}-editor-frigate-import`;

interface CameraChoice {
  readonly id: string;
  readonly label: string;
}

/** Owns the temporary selection. The card editor still applies the camera draft. */
class FrigateCameraImport extends LitElement {
  static styles = frigateCameraImportStyles;
  static properties = {
    total: { attribute: false },
    available: { attribute: false },
    room: { attribute: false },
    language: { attribute: false },
    progress: { attribute: false },
    addCameras: { attribute: false },
    _open: { state: true },
    _selected: { state: true },
  };

  public total = 0;
  public available: readonly CameraChoice[] = [];
  public room = 0;
  public language?: string;
  public progress?: FrigateImportProgress;
  public addCameras?: (ids: readonly string[]) => void;
  private _open = false;
  private _selected: ReadonlySet<string> = new Set();

  protected render() {
    const t = localizeAdditionalCatalog(discoveryEnglish, this.language);
    const locale = supportedLanguage(this.language);
    const options = [...this.available].sort((left, right) =>
      left.label.localeCompare(right.label, locale),
    );
    const limit = Math.min(this.room, options.length);
    const selected = options
      .filter(({ id }) => this._selected.has(id))
      .slice(0, limit);
    const ids = new Set(selected.map(({ id }) => id));
    return html`
      <section aria-labelledby="frigate-heading">
        <div class="header">
          <div>
            <h3 id="frigate-heading">${t("editor.frigate_cameras")}</h3>
            <p>
              ${t("editor.frigate_camera_count", {
                configured: this.total - options.length,
                total: this.total,
              })}
            </p>
          </div>
          <ha-button
            class="open-picker"
            size="s"
            appearance="outlined"
            variant="brand"
            .disabled=${!limit || Boolean(this.progress)}
            aria-expanded=${this._open}
            @click=${this._toggle}
          >
            ${t("editor.add_frigate_cameras")}
          </ha-button>
        </div>
        ${
          this.progress
            ? html`<div class="progress">
                <p id="frigate-progress-label" role="status">
                  ${t("editor.frigate_import_progress", { ...this.progress })}
                </p>
                <progress
                  aria-labelledby="frigate-progress-label"
                  .value=${this.progress.completed}
                  .max=${this.progress.total}
                ></progress>
              </div>`
            : this._open && limit
              ? html`
                  <div
                    class="picker"
                    role="group"
                    aria-label=${t("editor.choose_frigate_cameras")}
                  >
                    <label class="select-all">
                      <input
                        type="checkbox"
                        .checked=${ids.size === limit}
                        .indeterminate=${ids.size > 0 && ids.size < limit}
                        @change=${() => {
                          this._selected =
                            ids.size === limit
                              ? new Set()
                              : new Set(
                                  [
                                    ...ids,
                                    ...options.map(({ id }) => id),
                                  ].slice(0, limit),
                                );
                        }}
                      />
                      ${
                        limit < options.length
                          ? t("editor.select_frigate_cameras_up_to", {
                              count: limit,
                            })
                          : t("editor.select_all_frigate_cameras")
                      }
                    </label>
                    <div class="choices">
                      ${options.map(
                        ({ id, label }) => html`
                          <label>
                            <input
                              type="checkbox"
                              .checked=${ids.has(id)}
                              ?disabled=${!ids.has(id) && ids.size === limit}
                              @change=${(event: Event) => {
                                const next = new Set(ids);
                                if (
                                  (event.currentTarget as HTMLInputElement)
                                    .checked
                                )
                                  next.add(id);
                                else next.delete(id);
                                this._selected = next;
                              }}
                            />
                            <span class="camera-label">
                              <span>${label}</span>
                              <small>${id}</small>
                            </span>
                          </label>
                        `,
                      )}
                    </div>
                    <div class="actions">
                      <ha-button
                        size="s"
                        appearance="plain"
                        @click=${this._toggle}
                      >
                        ${t("editor.cancel_frigate_import")}
                      </ha-button>
                      <ha-button
                        size="s"
                        appearance="accent"
                        variant="brand"
                        .disabled=${!ids.size}
                        @click=${() => {
                          this._open = false;
                          this._selected = new Set();
                          this.addCameras?.([...ids]);
                        }}
                      >
                        ${t("editor.add_selected_frigate_cameras", { count: ids.size })}
                      </ha-button>
                    </div>
                  </div>
                `
              : nothing
        }
      </section>
    `;
  }

  private readonly _toggle = (): void => {
    this._open = !this._open;
    this._selected = new Set();
    void this.updateComplete.then(() => {
      const selector = this._open ? ".select-all input" : ".open-picker";
      this.renderRoot.querySelector<HTMLElement>(selector)?.focus();
    });
  };
}

if (!customElements.get(EDITOR_FRIGATE_IMPORT_TAG)) {
  customElements.define(EDITOR_FRIGATE_IMPORT_TAG, FrigateCameraImport);
}
