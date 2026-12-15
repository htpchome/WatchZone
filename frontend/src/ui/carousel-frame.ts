import { html, LitElement, nothing, type PropertyValues } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  CAROUSEL_FRAME_CHANGE_EVENT,
  CAROUSEL_FRAME_PLACEMENT_EVENT,
  CAROUSEL_FRAME_TAG,
  PAGED_CAROUSEL_VIEWPORT_EVENT,
} from "../core/constants";
import { ModalDialogInputController } from "./modal-dialog-input.controller";
import { isIconName, renderIcon } from "./icons";
import { roundButtonStyles } from "./controls/overlay-control.styles";
import { toolbarActivityButtonStyles } from "./controls/toolbar-activity-button.styles";
import { mediaCloseButtonStyles } from "./controls/media-close-button.styles";
import { renderControlTooltip } from "./tooltip";
import { controlTooltipStyles } from "./tooltip.styles";
import { carouselFrameStyles } from "./carousel-frame.styles";
import {
  CarouselFrameDrawerController,
  type CarouselFramePlacement,
  type CarouselFrameSide,
} from "./carousel-frame-drawer.controller";

export type { CarouselFramePlacement } from "./carousel-frame-drawer.controller";
import type {
  CarouselOrientation,
  PagedCarouselHandle,
  PagedCarouselViewportChange,
} from "./paged-carousel.controller";

export interface CarouselFrameItem {
  readonly id: string;
  readonly icon?: string;
  readonly label: string;
}
export interface CarouselFrameChange {
  readonly open: boolean;
  readonly id?: string;
}

interface CarouselOverlayInteraction {
  handlePointerEnter(event: PointerEvent): void;
  handlePointerLeave(): void;
  handleFocusIn(event: FocusEvent): void;
  handleFocusOut(event: FocusEvent): void;
  release(): void;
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
    dismissLabel: { attribute: false },
    previousLabel: { attribute: false },
    nextLabel: { attribute: false },
    orientation: { reflect: true },
    side: { reflect: true },
    placement: { attribute: false },
    overlayInteraction: { attribute: false },
    _effectivePlacement: { state: true },
    _sideFits: { state: true },
    _viewport: { state: true },
  };
  public items: readonly CarouselFrameItem[] = [];
  public activeId?: string;
  public open = false;
  public handleVisible = false;
  public label = "";
  public openLabel = "";
  public closeLabel = "";
  public dismissLabel = "";
  public previousLabel = "";
  public nextLabel = "";
  public orientation: CarouselOrientation = "vertical";
  public side: CarouselFrameSide = "left";
  public placement: CarouselFramePlacement = "overlay";
  public overlayInteraction?: CarouselOverlayInteraction;
  private _effectivePlacement: CarouselFramePlacement = "overlay";
  private _reportedRequest?: CarouselFramePlacement;
  private _sideFits = false;
  private _viewport?: PagedCarouselHandle;
  private readonly _input = new ModalDialogInputController(this);
  private readonly _drawer = new CarouselFrameDrawerController(
    this,
    () => this.placement,
    () => this.side,
    () => this.open,
    (placement) => this._updatePlacement(placement),
    () => this._close(),
    () => this.handleVisible,
    (fits) => {
      this._sideFits = fits;
    },
  );

  public get effectivePlacement(): CarouselFramePlacement {
    return this._effectivePlacement;
  }

  private get _orientation(): CarouselOrientation {
    return this._effectivePlacement === "bottom_drawer"
      ? "horizontal"
      : this.orientation;
  }

  private _updatePlacement(placement: CarouselFramePlacement): void {
    if (
      this._effectivePlacement === placement &&
      this._reportedRequest === this.placement
    )
      return;
    if (this._effectivePlacement === "overlay" && placement !== "overlay")
      this.overlayInteraction?.release();
    this._reportedRequest = this.placement;
    this._effectivePlacement = placement;
    this.setAttribute("effective-placement", placement);
    this._viewport?.setOrientation(this._orientation);
    this.dispatchEvent(
      new CustomEvent(CAROUSEL_FRAME_PLACEMENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: { placement },
      }),
    );
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("effective-placement", this._effectivePlacement);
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
  protected willUpdate(changed: PropertyValues<this>): void {
    if (changed.has("open") && this.open) this._reportedRequest = undefined;
  }

  protected updated(changed: PropertyValues<this>): void {
    if (changed.has("open") && !this.open) this._viewport?.dismissPreview();
    if (changed.has("orientation"))
      this._viewport?.setOrientation(this._orientation);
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
      handle.setOrientation(this._orientation);
      this.requestUpdate();
    } else if (this._viewport?.element === element) this._viewport = undefined;
  };

  protected render() {
    const drawer = this._effectivePlacement !== "overlay";
    const bottomDrawer = this._effectivePlacement === "bottom_drawer";
    const contentInteraction = drawer ? undefined : this.overlayInteraction;
    const presented = this.open || drawer;
    const anchoredHandle = drawer || this.placement !== "overlay";
    const closeButton = drawer
      ? html`<button
          class="drawer-close wzc-media-close"
          type="button"
          aria-label=${this.dismissLabel || this.closeLabel}
          title=${this.dismissLabel || this.closeLabel}
          @click=${this._close}
        >
          ${renderIcon("close")}
        </button>`
      : nothing;
    const swipeArea = drawer
      ? html`<div
          class="swipe-handle"
          aria-hidden="true"
          @pointerdown=${this._drawer.handlePointerDown}
          @pointermove=${this._drawer.handlePointerMove}
          @pointerup=${this._drawer.handlePointerUp}
          @pointercancel=${this._drawer.handlePointerCancel}
          @lostpointercapture=${this._drawer.handlePointerCancel}
        ></div>`
      : nothing;
    return html`<div
      class="frame"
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
          this._close();
        }
      }}
    >
      <div
        class="drawer-clip"
        ?inert=${!this.open && drawer}
        @pointerenter=${contentInteraction?.handlePointerEnter}
        @pointerleave=${contentInteraction?.handlePointerLeave}
        @focusin=${contentInteraction?.handleFocusIn}
        @focusout=${contentInteraction?.handleFocusOut}
      >
        <div class="drawer-surface">
          <section class="panel" ?hidden=${!presented} aria-label=${this.label}>
            <button
              class="page previous"
              type="button"
              aria-label=${this.previousLabel}
              title=${this.previousLabel}
              ?disabled=${!this._viewport?.previous}
              @click=${() => this._viewport?.page(-1)}
            >
              ${renderIcon(this._orientation === "vertical" ? "chevronUp" : "chevronLeft")}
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
              ${renderIcon(this._orientation === "vertical" ? "chevronDown" : "chevronRight")}
            </button>
          </section>
          <div
            class="edge"
            ?hidden=${!presented && (anchoredHandle || !this.handleVisible)}
          >
            ${
              presented
                ? html`
                    <nav
                      class=${drawer ? "drawer-tabs" : nothing}
                      role="tablist"
                      aria-orientation=${this._orientation}
                      aria-label=${this.label}
                    >
                      ${repeat(
                        this.items,
                        ({ id }) => id,
                        (item, index) => this._renderTab(item, index, drawer),
                      )}
                    </nav>
                  `
                : nothing
            }
            <div class="edge-actions">
              ${!anchoredHandle ? this._handle() : nothing}
              ${this.open ? html`<div class="accessories"><slot name="accessories"></slot></div>` : nothing}
            </div>
          </div>
          ${
            bottomDrawer
              ? html`<footer class="drawer-footer">
                  ${swipeArea}${closeButton}
                </footer>`
              : html`${swipeArea}${closeButton}`
          }
        </div>
      </div>
      ${
        anchoredHandle
          ? html`<div
              class="edge opener"
              ?hidden=${!presented && !this.handleVisible}
              @pointerenter=${this.overlayInteraction?.handlePointerEnter}
              @pointerleave=${this.overlayInteraction?.handlePointerLeave}
              @focusin=${this.overlayInteraction?.handleFocusIn}
              @focusout=${this.overlayInteraction?.handleFocusOut}
            >
              <div class="edge-actions">${this._handle()}</div>
            </div>`
          : nothing
      }
    </div>`;
  }

  private _handle() {
    const placement = this.open
      ? this._effectivePlacement
      : this.placement === "side_drawer" && !this._sideFits
        ? "overlay"
        : this.placement;
    const inline =
      placement === "side_drawer" ||
      (placement === "overlay" && this.orientation === "vertical");
    const opensForward =
      placement === "side_drawer"
        ? this.side === "right"
        : placement === "bottom_drawer" || (inline && this.side === "left");
    const forward = this.open ? !opensForward : opensForward;
    return html`
      <button
        class="handle"
        type="button"
        aria-expanded=${this.open}
        aria-label=${this.open ? this.closeLabel : this.openLabel}
        title=${this.open ? this.closeLabel : this.openLabel}
        @click=${() => this._change(!this.open)}
      >
        ${renderIcon(
          inline
            ? forward
              ? "chevronRight"
              : "chevronLeft"
            : forward
              ? "chevronDown"
              : "chevronUp",
        )}
      </button>
    `;
  }

  private readonly _close = (): void => {
    this._change(false);
    void this.updateComplete.then(() =>
      this.renderRoot
        .querySelector<HTMLButtonElement>(".handle")
        ?.focus({ preventScroll: true }),
    );
  };

  private _renderTab(item: CarouselFrameItem, index: number, drawer: boolean) {
    const selected = this.open && item.id === this.activeId;
    const icon =
      drawer && item.icon && isIconName(item.icon) ? item.icon : undefined;
    const id = `carousel-tab-${index}`;
    return html`<button
        id=${icon ? id : nothing}
        class=${icon ? `round-button stage-stack-button${selected ? " active" : ""}` : "tab"}
        type="button"
        role="tab"
        aria-label=${icon ? item.label : nothing}
        aria-selected=${selected}
        tabindex=${item.id === this.activeId ? 0 : -1}
        @keydown=${(event: KeyboardEvent) => this._navigate(event, index)}
        @click=${() => this._change(true, item.id)}
      >
        ${icon ? renderIcon(icon) : item.label}
      </button>
      ${icon ? renderControlTooltip(id, item.label) : nothing}`;
  }

  private _navigate(event: KeyboardEvent, index: number): void {
    const next =
      event.key ===
      (this._orientation === "vertical" ? "ArrowDown" : "ArrowRight")
        ? (index + 1) % this.items.length
        : event.key ===
            (this._orientation === "vertical" ? "ArrowUp" : "ArrowLeft")
          ? (index + this.items.length - 1) % this.items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? this.items.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    this._change(true, this.items[next]!.id);
    const tabs =
      this.renderRoot.querySelectorAll<HTMLButtonElement>('button[role="tab"]');
    tabs[next]?.focus();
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
  public static styles = [
    mediaCloseButtonStyles,
    ...roundButtonStyles,
    toolbarActivityButtonStyles,
    controlTooltipStyles,
    carouselFrameStyles,
  ];
}
if (!customElements.get(CAROUSEL_FRAME_TAG))
  customElements.define(CAROUSEL_FRAME_TAG, CarouselFrame);
