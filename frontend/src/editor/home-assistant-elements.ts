import { html, LitElement, nothing, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  CAMERA_ELEMENTS_TAG,
  CAMERA_ELEMENTS_EDITOR_TAG,
  CAMERA_ELEMENTS_SELECT_EVENT,
  CAMERA_ELEMENTS_POSITION_EVENT,
  CAMERA_ELEMENTS_CHANGE_EVENT,
  CAMERA_ELEMENTS_ARRANGE_EVENT,
} from "../core/constants";
import { cameraImageUrl, type HomeAssistant } from "../core/home-assistant";
import {
  englishLocalize,
  type TranslationKey,
  type LocalizeFunction,
} from "../core/localization";
import {
  createNativeElement,
  createNativeEditor,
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
  elementIsComplete,
  type ElementsSettings,
  type ElementType,
  type PictureElement,
} from "../ui/home-assistant-elements/model";
import "../ui/home-assistant-elements/elements";
import { elementsEditorStyles } from "./home-assistant-elements.styles";
const elementsTag = unsafeStatic(CAMERA_ELEMENTS_TAG);
const selectEvent = unsafeStatic(CAMERA_ELEMENTS_SELECT_EVENT);
const positionEvent = unsafeStatic(CAMERA_ELEMENTS_POSITION_EVENT);

export class HomeAssistantElementsEditor extends LitElement {
  static properties = {
    value: { attribute: false },
    hass: { attribute: false },
    entityId: { attribute: false },
    localize: { attribute: false },
    arranging: { type: Boolean, reflect: true },
    _selected: { state: true },
    _native: { state: true },
    _error: { state: true },
  };
  static styles = elementsEditorStyles;
  value?: unknown;
  hass?: HomeAssistant;
  entityId = "";
  localize: LocalizeFunction = englishLocalize;
  arranging = false;
  private _selected?: string;
  private _native?: NativeElement;
  private _error = "";
  private _settings: ElementsSettings = { visibility: "always", elements: [] };
  private _editorKey?: string;
  private _editorGeneration = 0;
  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("value")) {
      try {
        this._settings = parseElementsSettings(this.value);
        this._error = "";
      } catch {
        this._error = this.localize("elements.invalid");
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
    const selected = this._item();
    if (changed.has("value") && selected && this._native)
      setNativeConfig(
        this._native,
        nativeElementConfig(selected, false),
        this.hass,
      );
    const key = selected ? `${selected.id}:${selected.type}` : undefined;
    if (this.isConnected && key !== this._editorKey) {
      this._editorKey = key;
      this._loadEditor(selected);
    }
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
  private _item(): PictureElement | undefined {
    return walkElements(this._settings.elements).find(
      (item) => item.id === this._selected,
    );
  }
  private _loadEditor(item?: PictureElement): void {
    this._native = undefined;
    const generation = ++this._editorGeneration;
    if (!item) return;
    const config = nativeElementConfig(item, false);
    // Load native editors with a usable draft; native renderers reject incomplete entities/actions.
    const stub = {
      ...config,
      ...(item.type.startsWith("state-") && !item.entity
        ? { entity: this.entityId }
        : {}),
      ...(item.type === "image" && !item.image ? { image: "/" } : {}),
      ...(item.type === "action-button" && !item.action
        ? { action: "homeassistant.turn_on" }
        : {}),
    };
    void createNativeElement(stub, this.hass)
      .then((element) => createNativeEditor(element, config, this.hass))
      .then((editor) => {
        if (generation === this._editorGeneration && this.isConnected) {
          const current = this._item();
          if (editor && current) {
            setNativeConfig(
              editor,
              nativeElementConfig(current, false),
              this.hass,
            );
          }
          this._native = editor;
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
    const selected = this._item();
    return html`<div class="toolbar">
        <button type="button" @click=${this._toggleArrange}>
          ${this.localize(this.arranging ? "elements.back" : "elements.arrange")}
        </button>
        <select
          aria-label=${this.localize("elements.add")}
          @change=${this._add}
          .value=${""}
        >
          <option value="">${this.localize("elements.add")}</option>
          ${ELEMENT_TYPES.map((type) => html`<option value=${type}>${this.localize(`elements.type.${type}`)}</option>`)}
        </select>
        <select
          aria-label=${this.localize("elements.visibility")}
          .value=${this._settings.visibility}
          @change=${(event: Event) => this._commit({ ...this._settings, visibility: (event.target as HTMLSelectElement).value as ElementsSettings["visibility"] })}
        >
          <option value="always">${this.localize("elements.always")}</option>
          <option value="controls">
            ${this.localize("elements.controls")}
          </option>
        </select>
      </div>
      ${this._error ? html`<p class="error" role="alert">${this._error}</p>` : nothing}
      <div class="workspace">
        <section ?hidden=${!this.arranging}>
          <div class="canvas" @click=${this._place}>
            ${this.hass && cameraImageUrl(this.hass, this.entityId) ? html`<img src=${cameraImageUrl(this.hass, this.entityId)!} alt="" />` : nothing}
            ${staticHtml`<${elementsTag} .settings=${this._settings} .hass=${this.hass} .editing=${true} .selectedId=${this._selected}
            @${selectEvent}=${(event: CustomEvent<string>) => {
              this._selected = event.detail;
            }}
            @${positionEvent}=${(event: CustomEvent<{ id: string; left: number; top: number }>) => this._position(event.detail.id, event.detail.left, event.detail.top)}
          ></${elementsTag}>`}
          </div>
          <p class="hint">${this.localize("elements.arrange_help")}</p>
        </section>
        <section>
          <div class="layers">
            ${this._settings.elements.map((item) => this._layer(item, false))}
          </div>
          ${
            selected
              ? html`<div class="fields">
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
                      : html`<p class="hint">
                          ${this.localize("elements.conditional_help")}
                        </p>`
                  }
                  ${selected.type === "state-badge" ? html`<label><ha-switch aria-label=${this.localize("elements.show_name")} .checked=${selected.show_name ?? selected.name !== null} @change=${(event: Event) => this._update(selected.id, { ...selected, show_name: (event.target as HTMLInputElement).checked })}></ha-switch>${this.localize("elements.show_name")}</label>` : nothing}
                  ${this._native ? html`<div class="native-editor" @config-changed=${this._nativeChanged}>${this._native}</div>` : this._basicFields(selected)}
                </div>`
              : html`<p class="hint">${this.localize("elements.empty")}</p>`
          }
        </section>
      </div>`;
  }
  private _layer(item: PictureElement, child: boolean): unknown {
    return html`<div class="layer" ?data-child=${child}>
        <button
          type="button"
          class="select"
          aria-pressed=${String(this._selected === item.id)}
          @click=${() => {
            this._selected = item.id;
          }}
        >
          ${typeof item.title === "string" && item.title ? item.title : typeof item.entity === "string" && item.entity ? item.entity : this.localize(`elements.type.${item.type}`)}
        </button>
        <button
          type="button"
          aria-label=${this.localize("common.remove")}
          @click=${() => this._commit({ ...this._settings, elements: updateElement(this._settings.elements, item.id, () => undefined) })}
        >
          ×
        </button>
      </div>
      ${(item.elements ?? []).map((element) => this._layer(element, true))}`;
  }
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
    this.dispatchEvent(
      new CustomEvent(CAMERA_ELEMENTS_ARRANGE_EVENT, {
        detail: this.arranging,
        bubbles: true,
        composed: true,
      }),
    );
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
  private _position(id: string, left: number, top: number): void {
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
      },
    });
  }
  private _add = (event: Event): void => {
    const type = (event.target as HTMLSelectElement).value as ElementType;
    (event.target as HTMLSelectElement).value = "";
    if (!ELEMENT_TYPES.includes(type)) return;
    const id = createElementId();
    const item: PictureElement = {
      id,
      type,
      style: type === "conditional" ? {} : { left: "50%", top: "50%" },
      ...(type === "conditional" ? { conditions: [], elements: [] } : {}),
      ...(type.startsWith("state-") ? { entity: this.entityId } : {}),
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
    const parent = this._item();
    const elements =
      parent?.type === "conditional"
        ? updateElement(this._settings.elements, parent.id, (value) => ({
            ...value,
            elements: [...(value.elements ?? []), item],
          }))
        : [...this._settings.elements, item];
    this._selected = id;
    this._commit({ ...this._settings, elements });
  };
  private _nativeChanged = (
    event: CustomEvent<{ config: Record<string, unknown> }>,
  ): void => {
    event.stopPropagation();
    const selected = this._item();
    if (!selected || !event.detail.config) return;
    this._update(
      selected.id,
      reconcileNativeConfig(event.detail.config, selected),
    );
  };
  private _update(id: string, value: PictureElement): void {
    this._commit({
      ...this._settings,
      elements: updateElement(this._settings.elements, id, () => value),
    });
  }
  private _commit(value: ElementsSettings): void {
    let valid = false;
    try {
      this._settings = parseElementsSettings(value);
      this._error = "";
      valid = this._settings.elements.every(elementIsComplete);
      if (!valid) this._error = this.localize("elements.invalid");
    } catch {
      this._error = this.localize("elements.invalid");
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
