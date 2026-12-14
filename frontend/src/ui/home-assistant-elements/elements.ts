import { html, LitElement, nothing, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import {
  englishLocalize,
  type LocalizeFunction,
} from "../../core/localization";
import { ToastManager } from "../toast/manager";
import { repeat } from "lit/directives/repeat.js";
import { styleMap } from "lit/directives/style-map.js";
import { renderIcon } from "../icons";
import {
  CAMERA_ELEMENTS_TAG,
  CAMERA_ELEMENTS_POSITION_EVENT,
  CAMERA_ELEMENTS_SELECT_EVENT,
  TOAST_REGION_TAG,
} from "../../core/constants";
import type { HomeAssistant } from "../../core/home-assistant";
import {
  createNativeElement,
  enableNativeActions,
  applyElementAppearance,
  type NativeElement,
} from "./home-assistant-bridge";
import {
  elementIsComplete,
  nativeElementConfig,
  parseElementsSettings,
  runtimeElements,
  walkElements,
  type PictureElement,
  type ElementsSettings,
} from "./model";
import { elementsStyles } from "./elements.styles";

export class CameraElements extends LitElement {
  static properties = {
    settings: { attribute: false },
    localize: { attribute: false },
    hass: { attribute: false },
    editing: { type: Boolean },
    selectedId: { attribute: false },
    overlayVisible: { type: Boolean },
    active: { type: Boolean },
    _revision: { state: true },
  };
  static styles = elementsStyles;
  localize: LocalizeFunction = englishLocalize;
  private readonly _toasts = new ToastManager(this);
  settings?: unknown;
  hass?: HomeAssistant;
  editing = false;
  selectedId?: string;
  overlayVisible = true;
  active = true;
  private _revision = 0;
  private _cleanups = new Map<string, () => void>();
  private _value: ElementsSettings = { visibility: "always", elements: [] };
  private _nodes = new Map<
    string,
    { config: string; pending: boolean; node?: NativeElement }
  >();
  private _drag?: {
    id: string;
    pointer: number;
    x: number;
    y: number;
    left: number;
    top: number;
  };
  private _resize?: {
    item: PictureElement;
    pointer: number;
    x: number;
    y: number;
    width: number;
    height: number;
  };

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("settings")) {
      try {
        this._value = parseElementsSettings(this.settings);
      } catch {
        this._value = { visibility: "always", elements: [] };
        this._toasts.error(this.localize("elements.invalid"), {
          key: "elements",
        });
      }
      this._sync();
    }
    if (
      changed.has("hass") &&
      [...this._nodes.values()].some((entry) => !entry.node)
    )
      this._sync();
    if (changed.has("editing")) {
      this._drag = undefined;
      this._resize = undefined;
      this._sync();
      for (const { node } of this._nodes.values())
        if (node) node.inert = this.editing;
    }
    if (changed.has("hass"))
      for (const { node } of this._nodes.values())
        if (node) node.hass = this.hass;
    this.hidden =
      !this.active ||
      (!this.editing &&
        this._value.visibility === "controls" &&
        !this.overlayVisible);
    this.inert = this.hidden;
  }
  connectedCallback(): void {
    super.connectedCallback();
    for (const [id, { node }] of this._nodes)
      if (node) this._cleanups.set(id, enableNativeActions(node));
  }
  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._drag = undefined;
    this._resize = undefined;
    for (const cleanup of this._cleanups.values()) cleanup();
    this._cleanups.clear();
  }
  private _items(): readonly PictureElement[] {
    return this.editing
      ? walkElements(this._value.elements).filter(
          (item) => item.type !== "conditional",
        )
      : runtimeElements(this._value.elements);
  }
  private _sync(): void {
    const items = this._items();
    const ids = new Set(items.map((item) => item.id));
    for (const id of this._nodes.keys())
      if (!ids.has(id)) {
        this._nodes.delete(id);
        this._cleanups.get(id)?.();
        this._cleanups.delete(id);
      }
    for (const item of items) {
      const native = nativeElementConfig(item);
      // Placement belongs to the outer wrapper, including conditional children.
      if (item.type !== "conditional") native.style = {};
      const config = JSON.stringify(native);
      const existing = this._nodes.get(item.id)?.node;
      if (existing) applyElementAppearance(existing, item.style, item);
      if (
        this._nodes.get(item.id)?.config === config &&
        (this._nodes.get(item.id)?.node || this._nodes.get(item.id)?.pending)
      )
        continue;
      const entry: { config: string; pending: boolean; node?: NativeElement } =
        { config, pending: elementIsComplete(item) };
      this._cleanups.get(item.id)?.();
      this._cleanups.delete(item.id);
      this._nodes.set(item.id, entry);
      if (!elementIsComplete(item)) continue;
      void createNativeElement(native, this.hass)
        .then((node) => {
          if (this._nodes.get(item.id) !== entry) return;
          node.hass = this.hass;
          const current =
            this._items().find((current) => current.id === item.id) ?? item;
          applyElementAppearance(node, current.style, current);
          node.inert = this.editing;
          if (this.isConnected)
            this._cleanups.set(item.id, enableNativeActions(node));
          entry.pending = false;
          entry.node = node;
          this._revision++;
        })
        .catch(() => {
          if (this._nodes.get(item.id) === entry) {
            entry.pending = false;
            if (this.isConnected)
              this._toasts.error(this.localize("elements.native_unavailable"), {
                key: "elements",
              });
            this._revision++;
          }
        });
    }
  }
  protected render() {
    const selected = this._items().find((item) => item.id === this.selectedId);
    return html`${
      this.editing && selected
        ? html`<div
              class="guide x"
              style=${styleMap({ left: selected.style.left })}
            ></div>
            <div
              class="guide y"
              style=${styleMap({ top: selected.style.top })}
            ></div>`
        : nothing
    }
    ${repeat(
      this._items(),
      (item) => item.id,
      (item) =>
        html`<div
          class=${`element${item.id === this.selectedId && this.editing ? " selected" : ""}`}
          data-element-id=${item.id}
          ?data-image=${item.type === "image"}
          data-media-touch-ignore
          ?data-editing=${this.editing}
          style=${styleMap(item.type === "conditional" ? { inset: "0", transform: "none", pointerEvents: "none" } : { left: item.style.left, top: item.style.top, width: item.style.width ?? (item.type === "image" ? "30%" : undefined), height: item.style.height })}
          tabindex=${this.editing ? "0" : nothing}
          @pointerdown=${(event: PointerEvent) => this._start(event, item)}
          @pointermove=${this._move}
          @pointerup=${this._end}
          @pointercancel=${this._end}
          @lostpointercapture=${this._end}
          @click=${this._block}
          @dblclick=${this._block}
          @contextmenu=${this._block}
          @keydown=${(event: KeyboardEvent) => this._key(event, item)}
          @hass-action=${this._block}
        >
          ${this._nodes.get(item.id)?.node ?? (this.editing ? html`<span class="placeholder">${this.localize(`elements.type.${item.type}`)}</span>` : nothing)}
          ${
            this.editing && item.type === "image" && this.selectedId === item.id
              ? html`<button
                  class="resize-image"
                  aria-label=${this.localize("elements.resize_image")}
                  title=${this.localize("elements.resize_image")}
                  @pointerdown=${(event: PointerEvent) => this._startResize(event, item)}
                  @keydown=${(event: KeyboardEvent) => this._resizeKey(event, item)}
                >
                  ${renderIcon("resizeGrip")}
                </button>`
              : nothing
          }
        </div>`,
    )}
    ${staticHtml`<${unsafeStatic(TOAST_REGION_TAG)} .notices=${this._toasts.notices}></${unsafeStatic(TOAST_REGION_TAG)}>`}`;
  }
  private _block = (event: Event): void => {
    if (event.type !== "hass-action" || this.editing) event.stopPropagation();
    if (this.editing) event.preventDefault();
  };
  private _start(event: PointerEvent, item: PictureElement): void {
    event.stopPropagation();
    if (!this.editing || event.button !== 0) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).focus();
    this.dispatchEvent(
      new CustomEvent(CAMERA_ELEMENTS_SELECT_EVENT, {
        detail: item.id,
        bubbles: true,
        composed: true,
      }),
    );
    this._drag = {
      id: item.id,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: Number.parseFloat(item.style.left ?? "50"),
      top: Number.parseFloat(item.style.top ?? "50"),
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  private _move = (event: PointerEvent): void => {
    event.stopPropagation();
    if (this._resize?.pointer === event.pointerId) {
      const resize = this._resize;
      const horizontal = (event.clientX - resize.x) / resize.width;
      const vertical = (event.clientY - resize.y) / resize.height;
      this._size(
        resize.item,
        resize.width,
        resize.height,
        1 +
          (Math.abs(horizontal) >= Math.abs(vertical) ? horizontal : vertical),
      );
      return;
    }
    const drag = this._drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    const rect = this.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this._position(
      drag.id,
      drag.left + ((event.clientX - drag.x) / rect.width) * 100,
      drag.top + ((event.clientY - drag.y) / rect.height) * 100,
    );
  };
  private _end = (event: PointerEvent): void => {
    event.stopPropagation();
    this._drag = undefined;
    this._resize = undefined;
  };
  private _startResize(event: PointerEvent, item: PictureElement): void {
    event.stopPropagation();
    event.preventDefault();
    if (event.button !== 0) return;
    const button = event.currentTarget as HTMLButtonElement;
    const rect = button.parentElement!.getBoundingClientRect();
    this._resize = {
      item,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: rect.width,
      height: rect.height,
    };
    button.setPointerCapture(event.pointerId);
  }
  private _resizeKey(event: KeyboardEvent, item: PictureElement): void {
    event.stopPropagation();
    const delta = ["ArrowRight", "ArrowUp"].includes(event.key)
      ? 1
      : ["ArrowLeft", "ArrowDown"].includes(event.key)
        ? -1
        : 0;
    if (!delta) return;
    event.preventDefault();
    const rect = (
      event.currentTarget as HTMLElement
    ).parentElement!.getBoundingClientRect();
    this._size(
      item,
      rect.width,
      rect.height,
      1 + delta * (event.shiftKey ? 0.05 : 0.01),
    );
  }
  private _size(
    item: PictureElement,
    width: number,
    height: number,
    scale: number,
  ): void {
    const surface = this.getBoundingClientRect();
    if (!surface.width || !width || !height) return;
    const newWidth = Math.min(
      surface.width,
      Math.max(surface.width * 0.05, width * scale),
    );
    const newHeight = (height * newWidth) / width;
    const percentage = (value: number) =>
      Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
    this.dispatchEvent(
      new CustomEvent(CAMERA_ELEMENTS_POSITION_EVENT, {
        detail: {
          id: item.id,
          left: percentage(
            Number.parseFloat(item.style.left ?? "50") +
              ((newWidth - width) / surface.width) * 50,
          ),
          top: percentage(
            Number.parseFloat(item.style.top ?? "50") +
              ((newHeight - height) / surface.height) * 50,
          ),
          width: percentage((newWidth / surface.width) * 100),
          ...(item.style.height
            ? { height: percentage((newHeight / surface.height) * 100) }
            : {}),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }
  private _position(id: string, left: number, top: number): void {
    this.dispatchEvent(
      new CustomEvent(CAMERA_ELEMENTS_POSITION_EVENT, {
        detail: {
          id,
          left: Math.round(Math.min(100, Math.max(0, left)) * 10) / 10,
          top: Math.round(Math.min(100, Math.max(0, top)) * 10) / 10,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }
  private _key(event: KeyboardEvent, item: PictureElement): void {
    event.stopPropagation();
    if (!this.editing) return;
    const delta = event.shiftKey ? 5 : 1;
    const direction: Record<string, readonly [number, number]> = {
      ArrowLeft: [-delta, 0],
      ArrowRight: [delta, 0],
      ArrowUp: [0, -delta],
      ArrowDown: [0, delta],
    };
    if (direction[event.key]) {
      event.preventDefault();
      this._position(
        item.id,
        Number.parseFloat(item.style.left ?? "50") + direction[event.key][0],
        Number.parseFloat(item.style.top ?? "50") + direction[event.key][1],
      );
    }
  }
}
if (!customElements.get(CAMERA_ELEMENTS_TAG))
  customElements.define(CAMERA_ELEMENTS_TAG, CameraElements);
