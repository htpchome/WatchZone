import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import { booleanControlStyles } from "./boolean-control.styles";
import {
  CAMERA_ELEMENTS_TAG,
  CAMERA_ELEMENTS_EDITOR_TAG,
  CAMERA_ELEMENTS_SELECT_EVENT,
  CAMERA_ELEMENTS_POSITION_EVENT,
  CAMERA_ELEMENTS_CHANGE_EVENT,
  SORTABLE_LIST_TAG,
  SORTABLE_TILE_TAG,
  SORTABLE_REORDER_EVENT,
  SEGMENTED_CONTROL_TAG,
  SEGMENTED_CONTROL_VALUE_EVENT,
} from "../core/constants";
import type { CameraConfig, CardConfig } from "../core/config";
import "./home-assistant-elements-preview";
import { CAMERA_ELEMENTS_PREVIEW_TAG } from "../core/constants";
import { type HomeAssistant } from "../core/home-assistant";
import {
  englishLocalize,
  type TranslationKey,
  type LocalizeFunction,
} from "../core/localization";
import {
  createNativeEditor,
  imageEditorSchema,
  imageEditorData,
  imageEditorLabel,
  setNativeConfig,
  type NativeElement,
} from "../ui/home-assistant-elements/home-assistant-bridge";
import {
  ELEMENT_TYPES,
  createElementId,
  reconcileNativeConfig,
  parseElementsSettings,
  nativeElementConfig,
  updateElement,
  walkElements,
  missingElementField,
  ElementConfigError,
  type ElementsSettings,
  type ElementType,
  type PictureElement,
} from "../ui/home-assistant-elements/model";
import "../ui/home-assistant-elements/elements";
import "../ui/sortable-list";
import "../ui/segmented-control";
import type { SortableReorderDetail } from "../ui/sortable-list";
import { iconPath } from "../ui/icons";
import { requestElementRemoval } from "./remove-element-dialog";
import { elementsEditorStyles } from "./home-assistant-elements.styles";
const elementsTag = unsafeStatic(CAMERA_ELEMENTS_TAG);
const selectEvent = unsafeStatic(CAMERA_ELEMENTS_SELECT_EVENT);
const positionEvent = unsafeStatic(CAMERA_ELEMENTS_POSITION_EVENT);
const segmentedTag = unsafeStatic(SEGMENTED_CONTROL_TAG);
const segmentedEvent = unsafeStatic(SEGMENTED_CONTROL_VALUE_EVENT);

export class HomeAssistantElementsEditor extends LitElement {
  static properties = {
    value: { attribute: false },
    hass: { attribute: false },
    entityId: { attribute: false },
    camera: { attribute: false },
    cardConfig: { attribute: false },
    localize: { attribute: false },
    arranging: { type: Boolean, reflect: true },
    _selected: { state: true },
    _editing: { state: true },
    _native: { state: true },
    _error: { state: true },
  };
  static styles = [booleanControlStyles, elementsEditorStyles];
  value?: unknown;
  hass?: HomeAssistant;
  entityId = "";
  camera?: CameraConfig;
  cardConfig?: CardConfig;
  localize: LocalizeFunction = englishLocalize;
  arranging = false;
  private _selected?: string;
  private _editing?: string;
  private _removing?: PictureElement;
  private _native?: NativeElement;
  private _error = "";
  private _settings: ElementsSettings = { visibility: "always", elements: [] };
  private _editorKey?: string;
  private _nativeConfig?: string;
  private _editorGeneration = 0;
  private readonly _imageLabel = (schema: { name: string }): string =>
    imageEditorLabel(this.localize, schema);
  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("value")) {
      try {
        this._settings = parseElementsSettings(this.value);
        this._error = "";
      } catch (error) {
        this._error = this._validationMessage(error);
        this.dispatchEvent(
          new CustomEvent(CAMERA_ELEMENTS_CHANGE_EVENT, {
            detail: { value: this.value, valid: false },
            bubbles: true,
            composed: true,
          }),
        );
      }
    }
    if (changed.has("hass") && this._native) this._native.hass = this.hass;
    const selected = this._editing ? this._item(this._editing) : undefined;
    const key = selected ? `${selected.id}:${selected.type}` : undefined;
    if (this.isConnected && key !== this._editorKey) {
      this._editorKey = key;
      this._loadEditor(selected);
    } else if (changed.has("value") && selected) this._syncNative(selected);
  }
  private _syncNative(item: PictureElement): void {
    if (!this._native) return;
    const config = nativeElementConfig(item, false);
    const signature = JSON.stringify(config);
    if (signature === this._nativeConfig) return;
    setNativeConfig(this._native, config, this.hass);
    this._nativeConfig = signature;
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }
  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._editorGeneration++;
    this._editorKey = undefined;
    this._native = undefined;
  }
  private _item(id = this._selected): PictureElement | undefined {
    return walkElements(this._settings.elements).find((item) => item.id === id);
  }
  private _loadEditor(item?: PictureElement): void {
    this._native = undefined;
    this._nativeConfig = undefined;
    const generation = ++this._editorGeneration;
    if (!item) return;
    const config = nativeElementConfig(item, false);
    void createNativeEditor(config, this.hass)
      .then((editor) => {
        if (generation === this._editorGeneration && this.isConnected) {
          const current = this._item(this._editing);
          this._native = editor;
          this._nativeConfig = JSON.stringify(config);
          if (current) this._syncNative(current);
        }
      })
      .catch(() => {
        if (generation === this._editorGeneration) {
          this._native = undefined;
          this._error = this.localize("elements.native_unavailable");
        }
      });
  }
  protected render() {
    const selected = this._editing ? this._item(this._editing) : undefined;
    return html`<div class="toolbar">
        <ha-button
          appearance="plain"
          size="s"
          aria-expanded=${String(this.arranging)}
          @click=${this._toggleArrange}
        >
          <ha-icon slot="start" icon="mdi:vector-square-edit"></ha-icon>
          ${this.localize(this.arranging ? "elements.hide_preview" : "elements.show_preview")}
        </ha-button>
        <ha-selector
          .hass=${this.hass}
          .label=${this.localize("elements.visibility")}
          .selector=${{
            select: {
              mode: "dropdown",
              options: [
                { value: "always", label: this.localize("elements.always") },
                {
                  value: "controls",
                  label: this.localize("elements.controls"),
                },
              ],
            },
          }}
          .value=${this._settings.visibility}
          @value-changed=${(
            event: CustomEvent<{ value: ElementsSettings["visibility"] }>,
          ) => {
            event.stopPropagation();
            this._commit({ ...this._settings, visibility: event.detail.value });
          }}
        ></ha-selector>
      </div>
      ${this._error ? html`<p class="error" role="alert">${this._error}</p>` : nothing}
      <div class="workspace">
        <section ?hidden=${!this.arranging}>
          <div class="canvas" @click=${this._place}>
            ${this.arranging ? staticHtml`<${unsafeStatic(CAMERA_ELEMENTS_PREVIEW_TAG)} inert aria-hidden="true" .hass=${this.hass} .camera=${this.camera} .cardConfig=${this.cardConfig} .localize=${this.localize}></${unsafeStatic(CAMERA_ELEMENTS_PREVIEW_TAG)}>` : nothing}
            ${staticHtml`<${elementsTag} .settings=${this._settings} .hass=${this.hass} .editing=${true} .selectedId=${this._selected}
            @${selectEvent}=${(event: CustomEvent<string>) => {
              this._selected = event.detail;
            }}
            @${positionEvent}=${(event: CustomEvent<{ id: string; left: number; top: number; width?: number; height?: number }>) => this._position(event.detail.id, event.detail.left, event.detail.top, event.detail.width, event.detail.height)}
          ></${elementsTag}>`}
          </div>
          <p class="hint">${this.localize("elements.arrange_help")}</p>
        </section>
        <section>
          ${
            selected
              ? html`<div class="edit-heading">
                  <ha-button
                    appearance="plain"
                    size="s"
                    class="back-to-list"
                    @click=${() => {
                      this._editing = undefined;
                    }}
                    ><ha-icon slot="start" icon="mdi:arrow-left"></ha-icon
                    >${this.localize("elements.back")}</ha-button
                  >
                  <strong
                    >${this.localize(`elements.type.${selected.type}`)}</strong
                  >
                </div>`
              : html`<h3>${this.localize("elements.list")}</h3>
                  ${this._layers(this._settings.elements)}${this._addMenu()}`
          }
          ${
            selected
              ? html`<div class="fields">
                  ${this._incompleteMessage(selected) ? html`<p class="hint" role="status">${this._incompleteMessage(selected)}</p>` : nothing}
                  ${
                    selected.type !== "conditional"
                      ? html`<div class="position">
                          ${["left", "top"].map(
                            (key) =>
                              html`<label
                                >${this.localize(key === "left" ? "elements.x" : "elements.y")}<input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.1"
                                  .value=${String(Number.parseFloat(selected.style[key] ?? "50"))}
                                  @change=${(event: Event) => {
                                    const n = (event.target as HTMLInputElement)
                                      .valueAsNumber;
                                    if (Number.isFinite(n))
                                      this._update(selected.id, {
                                        ...selected,
                                        style: {
                                          ...selected.style,
                                          [key]: `${Math.min(100, Math.max(0, n))}%`,
                                        },
                                      });
                                  }}
                              /></label>`,
                          )}
                        </div>`
                      : nothing
                  }
                  ${
                    selected.type === "state-badge"
                      ? html`
                          <label class="switch-row"
                            ><ha-switch
                              class="boolean-option"
                              aria-label=${this.localize("elements.show_name")}
                              .checked=${selected.show_name ?? selected.name !== null}
                              @change=${(event: Event) => this._update(selected.id, { ...selected, show_name: (event.target as HTMLInputElement).checked })}
                            ></ha-switch
                            >${this.localize("elements.show_name")}</label
                          >
                          <label>${this.localize("elements.badge_size")}</label>
                          ${staticHtml`<${segmentedTag} .label=${this.localize("elements.badge_size")} .value=${selected.badge_size ?? "medium"} .options=${["small", "medium", "large"].map((value) => ({ value, label: this.localize(`elements.size.${value}` as TranslationKey) }))} @${segmentedEvent}=${(
                            event: CustomEvent<{
                              value: NonNullable<PictureElement["badge_size"]>;
                            }>,
                          ) => {
                            event.stopPropagation();
                            this._update(selected.id, {
                              ...selected,
                              badge_size: event.detail.value,
                            });
                          }}></${segmentedTag}>`}
                          <label class="switch-row"
                            ><ha-switch
                              class="boolean-option"
                              aria-label=${this.localize("elements.badge_theme")}
                              .checked=${selected.badge_theme === true}
                              @change=${(event: Event) => this._update(selected.id, { ...selected, badge_theme: (event.target as HTMLInputElement).checked })}
                            ></ha-switch
                            >${this.localize("elements.badge_theme")}</label
                          >
                        `
                      : nothing
                  }
                  ${
                    selected.type === "image"
                      ? html`
                          <label
                            >${this.localize("elements.image_width")}<input
                              aria-label=${this.localize("elements.image_width")}
                              .value=${String(selected.style.width ?? "30%")}
                              @change=${(event: Event) => this._update(selected.id, { ...selected, style: { ...selected.style, width: (event.target as HTMLInputElement).value.trim() || "30%" } })}
                          /></label>
                        `
                      : nothing
                  }
                  ${
                    selected.type === "conditional"
                      ? html`
                          <ha-selector
                            .hass=${this.hass}
                            .label=${this.localize("elements.field.title")}
                            .selector=${{ text: {} }}
                            .value=${selected.title ?? ""}
                            @value-changed=${(
                              event: CustomEvent<{ value: string }>,
                            ) => {
                              event.stopPropagation();
                              this._update(selected.id, {
                                ...selected,
                                title: event.detail.value,
                              });
                            }}
                          ></ha-selector>
                          ${
                            this._native
                              ? html`<ha-card-conditions-editor
                                  .hass=${this.hass}
                                  .conditions=${structuredClone(selected.conditions ?? [])}
                                  @value-changed=${(
                                    event: CustomEvent<{ value: unknown[] }>,
                                  ) => {
                                    event.stopPropagation();
                                    this._update(selected.id, {
                                      ...selected,
                                      conditions: event.detail.value,
                                    });
                                  }}
                                ></ha-card-conditions-editor>`
                              : nothing
                          }
                          ${this._layers(selected.elements ?? [], selected.id)}${this._addMenu(selected.id)}
                        `
                      : selected.type === "image" && this._native
                        ? html`<ha-form
                            class="image-editor"
                            .hass=${this.hass}
                            .data=${imageEditorData(selected)}
                            .schema=${imageEditorSchema}
                            .computeLabel=${this._imageLabel}
                            @value-changed=${(
                              event: CustomEvent<{
                                value: Record<string, unknown>;
                              }>,
                            ) => {
                              event.stopPropagation();
                              try {
                                this._update(
                                  selected.id,
                                  reconcileNativeConfig(
                                    event.detail.value,
                                    selected,
                                  ),
                                );
                              } catch (error) {
                                this._error = this._validationMessage(error);
                              }
                            }}
                          ></ha-form>`
                        : this._native
                          ? html`<div
                              class="native-editor"
                              @config-changed=${this._nativeChanged}
                            >
                              ${this._native}
                            </div>`
                          : this._basicFields(selected)
                  }
                </div>`
              : nothing
          }
        </section>
      </div> `;
  }
  private _layers(items: readonly PictureElement[], parentId?: string) {
    return staticHtml`<${unsafeStatic(SORTABLE_LIST_TAG)} class="layers"
      @${unsafeStatic(SORTABLE_REORDER_EVENT)}=${(
        event: CustomEvent<SortableReorderDetail>,
      ) => {
        event.stopPropagation();
        const { itemKey, toIndex } = event.detail;
        const elements = [...items];
        const from = elements.findIndex((item) => item.id === itemKey);
        if (from < 0 || toIndex < 0 || toIndex >= elements.length) return;
        elements.splice(toIndex, 0, elements.splice(from, 1)[0]);
        const parent = parentId ? this._item(parentId) : undefined;
        if (parent) this._update(parent.id, { ...parent, elements });
        else this._commit({ ...this._settings, elements });
      }}>
      ${repeat(
        items,
        (item) => item.id,
        (
          item,
        ) => staticHtml`<${unsafeStatic(SORTABLE_TILE_TAG)} .itemKey=${item.id} .localize=${this.localize}>
        <button type="button" class="select" @click=${() => {
          this._selected = item.id;
        }}>
          <span>${this.localize(`elements.type.${item.type}`)}</span>
          <small title=${this._incompleteMessage(item) ?? ""}>${this._incompleteMessage(item) ?? (typeof item.entity === "string" && item.entity ? item.entity : typeof item.title === "string" ? item.title : "")}</small>
        </button>
        <ha-icon-button slot="actions" class="tile-action" .path=${iconPath("close")} .label=${this.localize("common.remove")} aria-label=${this.localize("common.remove")} @click=${() => {
          this._removing = item;
          requestElementRemoval(this, {
            name: this.localize(`elements.type.${item.type}`),
            localize: this.localize,
            confirm: this._remove,
            cancel: () => {
              this._removing = undefined;
            },
          });
        }}></ha-icon-button>
        <ha-icon-button slot="actions" class="tile-action" .path=${iconPath("edit")} .label=${this.localize("common.edit")} aria-label=${this.localize("common.edit")} @click=${() => {
          this._selected = item.id;
          this._editing = item.id;
        }}></ha-icon-button>

      </${unsafeStatic(SORTABLE_TILE_TAG)}>`,
      )}
    </${unsafeStatic(SORTABLE_LIST_TAG)}>`;
  }
  private _addMenu(parentId?: string) {
    return html`<ha-dropdown
      placement="bottom-start"
      @wa-select=${(event: CustomEvent<{ item: { value: string } }>) => {
        event.stopPropagation();
        this._add(event.detail.item.value as ElementType, parentId);
      }}
    >
      <ha-button slot="trigger" appearance="filled" variant="brand" size="s"
        ><ha-icon slot="start" icon="mdi:playlist-plus"></ha-icon
        >${this.localize("elements.add")}</ha-button
      >
      ${ELEMENT_TYPES.map((type) => html`<ha-dropdown-item .value=${type}>${this.localize(`elements.type.${type}`)}</ha-dropdown-item>`)}
    </ha-dropdown>`;
  }
  private _remove = (): void => {
    const item = this._removing;
    if (!item) return;
    const removed = walkElements([item]);
    if (removed.some((value) => value.id === this._editing))
      this._editing = undefined;
    if (removed.some((value) => value.id === this._selected))
      this._selected = undefined;
    this._removing = undefined;
    this._commit({
      ...this._settings,
      elements: updateElement(
        this._settings.elements,
        item.id,
        () => undefined,
      ),
    });
  };
  private _basicFields(item: PictureElement) {
    const fields = item.type.startsWith("state-")
      ? ["entity"]
      : item.type === "icon"
        ? ["icon"]
        : item.type === "image"
          ? ["image"]
          : item.type === "action-button"
            ? ["action", "title"]
            : [];
    return html`${fields.map((field) => html`<label>${this.localize(`elements.field.${field}` as TranslationKey)}<input .value=${typeof item[field] === "string" ? (item[field] as string) : ""} @change=${(event: Event) => this._update(item.id, { ...item, [field]: (event.target as HTMLInputElement).value })} /></label>`)}`;
  }
  private _toggleArrange = (): void => {
    this.arranging = !this.arranging;
  };
  private _place = (event: MouseEvent): void => {
    if (
      !this._selected ||
      event
        .composedPath()
        .some(
          (node) =>
            node instanceof HTMLElement && node.hasAttribute("data-element-id"),
        )
    )
      return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this._position(
      this._selected,
      ((event.clientX - rect.left) / rect.width) * 100,
      ((event.clientY - rect.top) / rect.height) * 100,
    );
  };
  private _position(
    id: string,
    left: number,
    top: number,
    width?: number,
    height?: number,
  ): void {
    const item = walkElements(this._settings.elements).find(
      (element) => element.id === id,
    );
    if (!item || item.type === "conditional") return;
    this._update(id, {
      ...item,
      style: {
        ...item.style,
        left: `${Math.round(left * 10) / 10}%`,
        top: `${Math.round(top * 10) / 10}%`,
        ...(width !== undefined ? { width: `${width}%` } : {}),
        ...(height !== undefined ? { height: `${height}%` } : {}),
      },
    });
  }
  private _add(type: ElementType, parentId?: string): void {
    if (!ELEMENT_TYPES.includes(type)) return;
    const id = createElementId();
    const item: PictureElement = {
      id,
      type,
      style: type === "conditional" ? {} : { left: "50%", top: "50%" },
      ...(type === "conditional" ? { conditions: [], elements: [] } : {}),
      ...(type.startsWith("state-") ? { entity: "" } : {}),
      ...(type === "icon"
        ? { icon: "mdi:lightbulb", tap_action: { action: "none" } }
        : {}),
      ...(type === "action-button"
        ? {
            action: "homeassistant.turn_on",
            title: this.localize("elements.type.action-button"),
          }
        : {}),
    };
    const parent = parentId ? this._item(parentId) : undefined;
    const elements =
      parent?.type === "conditional"
        ? updateElement(this._settings.elements, parent.id, (value) => ({
            ...value,
            elements: [...(value.elements ?? []), item],
          }))
        : [...this._settings.elements, item];
    this._selected = id;
    this._editing = id;
    this._commit({ ...this._settings, elements });
  }
  private _nativeChanged = (
    event: CustomEvent<{ config: Record<string, unknown> }>,
  ): void => {
    event.stopPropagation();
    const selected = this._editing ? this._item(this._editing) : undefined;
    if (!selected || !event.detail.config) return;
    try {
      this._update(
        selected.id,
        reconcileNativeConfig(event.detail.config, selected),
      );
    } catch (error) {
      this._error = this._validationMessage(error);
    }
  };
  private _update(id: string, value: PictureElement): void {
    this._commit({
      ...this._settings,
      elements: updateElement(this._settings.elements, id, () => value),
    });
  }
  private _incompleteMessage(item: PictureElement): string | undefined {
    const field = missingElementField(item);
    return field
      ? this.localize("elements.incomplete", {
          field: this.localize(`elements.field.${field}` as TranslationKey),
        })
      : undefined;
  }
  private _validationMessage(error: unknown): string {
    if (!(error instanceof ElementConfigError))
      return this.localize("elements.invalid");
    const item = this._item(error.elementId);
    return this.localize(
      error.position ? "elements.invalid_position" : "elements.invalid_field",
      {
        element: item
          ? `${this.localize(`elements.type.${item.type}`)}${item.entity ? ` (${String(item.entity)})` : ""}`
          : this.localize("elements.heading"),
        field: error.field,
      },
    );
  }
  private _commit(value: ElementsSettings): void {
    let valid = false;
    try {
      this._settings = parseElementsSettings(value);
      this._error = "";
      valid = true;
    } catch (error) {
      this._error = this._validationMessage(error);
    }
    this.value = value;
    this.requestUpdate();
    this.dispatchEvent(
      new CustomEvent(CAMERA_ELEMENTS_CHANGE_EVENT, {
        detail: { value, valid },
        bubbles: true,
        composed: true,
      }),
    );
  }
}
if (!customElements.get(CAMERA_ELEMENTS_EDITOR_TAG))
  customElements.define(
    CAMERA_ELEMENTS_EDITOR_TAG,
    HomeAssistantElementsEditor,
  );
