import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  CAROUSEL_FRAME_CHANGE_EVENT,
  CAROUSEL_FRAME_TAG,
  PAGED_CAROUSEL_VIEWPORT_EVENT,
} from "../core/constants";
import { ModalDialogInputController } from "./modal-dialog-input.controller";
import { renderIcon } from "./icons";
import { carouselFrameStyles } from "./carousel-frame.styles";
import { CarouselFramePlacementController } from "./carousel-frame-placement.controller";
import type {
  CarouselOrientation,
  PagedCarouselHandle,
  PagedCarouselViewportChange,
} from "./paged-carousel.controller";

export interface CarouselFrameItem {
  readonly id: string;
  readonly label: string;
}
export interface CarouselFrameChange {
  readonly open: boolean;
  readonly id?: string;
}

/** Reusable rail frame. Its owner supplies content, actions and selection. */
export class CarouselFrame extends LitElement {
  public static properties = {
    items: { attribute: false },
    activeId: { attribute: false },
    open: { type: Boolean, reflect: true },
    handleVisible: { attribute: false, type: Boolean },
    label: { type: String },
    openLabel: { attribute: false },
    closeLabel: { attribute: false },
    previousLabel: { attribute: false },
    nextLabel: { attribute: false },
    orientation: { reflect: true },
    placement: { attribute: false },
    anchor: { attribute: false },
    _outside: { state: true },
    _viewport: { state: true },
  };
  public items: readonly CarouselFrameItem[] = [];
  public activeId?: string;
  public open = false;
  public handleVisible = false;
  public label = "";
  public openLabel = "";
  public closeLabel = "";
  public previousLabel = "";
  public nextLabel = "";
  public orientation: CarouselOrientation = "vertical";
  public placement: "overlay" | "outside" = "overlay";
  public anchor?: HTMLElement;
  private _outside = false;
  private readonly _placement: CarouselFramePlacementController =
    new CarouselFramePlacementController(this, () => ({
      requested:
        this.placement === "outside" && this.orientation === "vertical",
      anchor: this.anchor ?? this,
      frame: this.renderRoot.querySelector<HTMLElement>(".frame"),
      outside: this._outside,
      setOutside: (outside) => {
        if (this._outside === outside) return;
        this._outside = outside;
        this.toggleAttribute("outside", outside);
      },
    }));
  private _viewport?: PagedCarouselHandle;
  private readonly _input = new ModalDialogInputController(this);

  public connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener(
      PAGED_CAROUSEL_VIEWPORT_EVENT,
      this._receiveViewport as EventListener,
    );
  }
  public disconnectedCallback(): void {
    this.removeEventListener(
      PAGED_CAROUSEL_VIEWPORT_EVENT,
      this._receiveViewport as EventListener,
    );
    this._viewport = undefined;
    super.disconnectedCallback();
  }
  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("orientation"))
      this._viewport?.setOrientation(this.orientation);
    if (changed.has("activeId") && !this._viewport?.element.isConnected)
      this._viewport = undefined;
  }
  private readonly _receiveViewport = (
    event: CustomEvent<PagedCarouselViewportChange>,
  ): void => {
    event.stopPropagation();
    const { element, handle } = event.detail;
    if (handle) {
      this._viewport = handle;
      handle.setOrientation(this.orientation);
      this.requestUpdate();
    } else if (this._viewport?.element === element) this._viewport = undefined;
  };

  protected render() {
    const accessories = this.open
      ? html`<div class="accessories"><slot name="accessories"></slot></div>`
      : nothing;
    return html`${
        this._outside && !this.open && this.handleVisible
          ? html`<button
              class="handle overlay-opener"
              type="button"
              aria-expanded="false"
              aria-label=${this.openLabel}
              title=${this.openLabel}
              @click=${() => this._change(true)}
            >
              ${renderIcon("chevronLeft")}
            </button>`
          : nothing
      }
      <div
        class="frame"
        popover=${this._outside ? "manual" : nothing}
        @keydown=${(event: KeyboardEvent) => {
          if (
            event.defaultPrevented ||
            event
              .composedPath()
              .some((node) => node instanceof HTMLDialogElement && node.open)
          )
            return;
          if (event.key === "Escape" && this.open) {
            event.preventDefault();
            this._change(false);
            this.renderRoot
              .querySelector<HTMLButtonElement>(".handle")
              ?.focus();
          }
        }}
      >
        <section class="panel" ?hidden=${!this.open} aria-label=${this.label}>
          <button
            class="page previous"
            type="button"
            aria-label=${this.previousLabel}
            title=${this.previousLabel}
            ?disabled=${!this._viewport?.previous}
            @click=${() => this._viewport?.page(-1)}
          >
            ${renderIcon(this.orientation === "vertical" ? "chevronUp" : "chevronLeft")}
          </button>
          <div class="content"><slot></slot></div>
          <button
            class="page next"
            type="button"
            aria-label=${this.nextLabel}
            title=${this.nextLabel}
            ?disabled=${!this._viewport?.next}
            @click=${() => this._viewport?.page(1)}
          >
            ${renderIcon(this.orientation === "vertical" ? "chevronDown" : "chevronRight")}
          </button>
        </section>
        <div
          class="edge"
          ?hidden=${!this.open && (!this.handleVisible || this._outside)}
        >
          ${
            this.open
              ? html`
                  <nav
                    role="tablist"
                    aria-orientation=${this.orientation}
                    aria-label=${this.label}
                  >
                    ${repeat(
                      this.items,
                      ({ id }) => id,
                      (item, index) =>
                        html`<button
                          class="tab"
                          type="button"
                          role="tab"
                          aria-selected=${this.open && item.id === this.activeId}
                          tabindex=${item.id === this.activeId ? 0 : -1}
                          @keydown=${(event: KeyboardEvent) => this._navigate(event, index)}
                          @click=${() => this._change(true, item.id)}
                        >
                          ${item.label}
                        </button>`,
                    )}
                  </nav>
                `
              : nothing
          }
          <div class="edge-actions">
            ${this.orientation === "vertical" ? accessories : nothing}
            ${
              this._outside && !this.open
                ? nothing
                : html`<button
                    class="handle"
                    type="button"
                    aria-expanded=${this.open}
                    aria-label=${this.open ? this.closeLabel : this.openLabel}
                    title=${this.open ? this.closeLabel : this.openLabel}
                    @click=${() => this._change(!this.open)}
                  >
                    ${renderIcon(this.orientation === "vertical" ? (this.open !== this._outside ? "chevronLeft" : "chevronRight") : this.open ? "chevronDown" : "chevronUp")}
                  </button>`
            }
            ${this.orientation === "horizontal" ? accessories : nothing}
          </div>
        </div>
      </div>`;
  }

  private _navigate(event: KeyboardEvent, index: number): void {
    const next =
      event.key ===
      (this.orientation === "vertical" ? "ArrowDown" : "ArrowRight")
        ? (index + 1) % this.items.length
        : event.key ===
            (this.orientation === "vertical" ? "ArrowUp" : "ArrowLeft")
          ? (index + this.items.length - 1) % this.items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? this.items.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    this._change(true, this.items[next]!.id);
    this.renderRoot.querySelectorAll<HTMLButtonElement>(".tab")[next]?.focus();
  }

  private _change(open: boolean, id?: string): void {
    this.dispatchEvent(
      new CustomEvent<CarouselFrameChange>(CAROUSEL_FRAME_CHANGE_EVENT, {
        bubbles: true,
        composed: true,
        detail: { open, ...(id ? { id } : {}) },
      }),
    );
  }
  public static styles = carouselFrameStyles;
}
if (!customElements.get(CAROUSEL_FRAME_TAG))
  customElements.define(CAROUSEL_FRAME_TAG, CarouselFrame);
