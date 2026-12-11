import type { ReactiveController, ReactiveControllerHost } from "lit";
import { PresentationLayerController } from "../presentation-layer.controller";

const POPOVER_GAP = 4;
const VIEWPORT_MARGIN = 16;

export type AnchoredPopoverPlacement = "above" | "below" | "left" | "right";

export interface AnchoredPopoverGeometry {
  readonly left: number;
  readonly maxHeight: number;
  readonly placement: AnchoredPopoverPlacement;
  readonly top: number;
}

export interface AnchoredPopoverOptions {
  readonly alignment?: "start" | "end" | "center";
  readonly preferredPlacement?: "above" | "below";
  readonly widthScale?: number;
  readonly viewportMargin?: number;
}

interface Rectangle {
  readonly bottom: number;
  readonly height: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly width: number;
}

interface ViewportRectangle {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

/** Keeps an anchored popover in the top layer and attached to its trigger. */
export class AnchoredPopoverController implements ReactiveController {
  private _listening = false;
  private _popover?: HTMLElement;
  private _positionFrame?: number;
  private _scrollRoot?: Node;
  private readonly _layer: PresentationLayerController;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _open: () => boolean,
    private readonly _triggerSelector: string | (() => HTMLElement | null),
    private readonly _popoverSelector = ".popover",
    private readonly _positioned: () => boolean = () => true,
    private readonly _options: AnchoredPopoverOptions = {},
  ) {
    this._layer = new PresentationLayerController(_host, () =>
      this._position(),
    );
    _host.addController(this);
  }

  public hostUpdated(): void {
    if (!this._positioned()) {
      this._stopPositioning();
      return;
    }
    const popover = this._host.shadowRoot?.querySelector<HTMLElement>(
      this._popoverSelector,
    );
    if (!this._open() || !popover) {
      this._stopPositioning();
      return;
    }
    if (this._popover !== popover) this._layer.activate(popover);
    this._popover = popover;
    if (
      typeof popover.showPopover === "function" &&
      !popover.matches(":popover-open")
    ) {
      popover.showPopover();
    }
    this._startPositioning();
    this._schedulePosition();
  }

  public hostDisconnected(): void {
    this._stopPositioning();
  }

  private _startPositioning(): void {
    if (this._listening) return;
    this._listening = true;
    this._scrollRoot = this._host.getRootNode();
    this._scrollRoot.addEventListener("scroll", this._schedulePosition, true);
    window.addEventListener("resize", this._schedulePosition);
    window.addEventListener("scroll", this._schedulePosition, true);
    window.visualViewport?.addEventListener("resize", this._schedulePosition);
    window.visualViewport?.addEventListener("scroll", this._schedulePosition);
  }

  private _stopPositioning(): void {
    this._layer.deactivate();
    this._popover = undefined;
    if (this._positionFrame !== undefined) {
      window.cancelAnimationFrame(this._positionFrame);
      this._positionFrame = undefined;
    }
    if (!this._listening) return;
    this._listening = false;
    this._scrollRoot?.removeEventListener(
      "scroll",
      this._schedulePosition,
      true,
    );
    this._scrollRoot = undefined;
    window.removeEventListener("resize", this._schedulePosition);
    window.removeEventListener("scroll", this._schedulePosition, true);
    window.visualViewport?.removeEventListener(
      "resize",
      this._schedulePosition,
    );
    window.visualViewport?.removeEventListener(
      "scroll",
      this._schedulePosition,
    );
  }

  private readonly _schedulePosition = (): void => {
    if (this._positionFrame !== undefined) return;
    this._positionFrame = window.requestAnimationFrame(() => {
      this._positionFrame = undefined;
      this._position();
    });
  };

  private _position(): void {
    const popover = this._popover;
    const trigger =
      typeof this._triggerSelector === "function"
        ? this._triggerSelector()
        : this._host.shadowRoot?.querySelector<HTMLElement>(
            this._triggerSelector,
          );
    if (
      !popover ||
      !trigger ||
      (typeof popover.showPopover === "function" &&
        !popover.matches(":popover-open"))
    ) {
      return;
    }
    const visualViewport = window.visualViewport;
    const triggerBounds = trigger.getBoundingClientRect();
    if (this._options.widthScale !== undefined)
      popover.style.inlineSize = `${Math.min(triggerBounds.width * this._options.widthScale, Math.max(0, (visualViewport?.width ?? window.innerWidth) - 2 * (this._options.viewportMargin ?? VIEWPORT_MARGIN)))}px`;
    const geometry = anchoredPopoverGeometry(
      triggerBounds,
      popover.getBoundingClientRect(),
      {
        height: visualViewport?.height ?? window.innerHeight,
        left: visualViewport?.offsetLeft ?? 0,
        top: visualViewport?.offsetTop ?? 0,
        width: visualViewport?.width ?? window.innerWidth,
      },
      this._options,
    );
    popover.dataset.placement = geometry.placement;
    popover.style.left = `${geometry.left}px`;
    popover.style.maxHeight = `${geometry.maxHeight}px`;
    popover.style.top = `${geometry.top}px`;
  }
}

/** Pure placement policy shared by the filter, calendar and light popovers. */
export function anchoredPopoverGeometry(
  trigger: Rectangle,
  popover: Rectangle,
  viewport: ViewportRectangle,
  options: AnchoredPopoverOptions = {},
): AnchoredPopoverGeometry {
  const margin = options.viewportMargin ?? VIEWPORT_MARGIN;
  const viewportLeft = viewport.left + margin;
  const viewportTop = viewport.top + margin;
  const viewportRight = viewport.left + viewport.width - margin;
  const viewportBottom = viewport.top + viewport.height - margin;
  const below = Math.max(0, viewportBottom - trigger.bottom - POPOVER_GAP);
  const above = Math.max(0, trigger.top - POPOVER_GAP - viewportTop);
  const right = Math.max(0, viewportRight - trigger.right - POPOVER_GAP);
  const left = Math.max(0, trigger.left - POPOVER_GAP - viewportLeft);
  const clampedLeft = clamp(
    options.alignment === "start"
      ? trigger.left
      : options.alignment === "center"
        ? trigger.left + (trigger.width - popover.width) / 2
        : trigger.right - popover.width,
    viewportLeft,
    viewportRight - popover.width,
  );

  if (options.preferredPlacement === "above" && popover.height <= above) {
    return {
      left: clampedLeft,
      maxHeight: above,
      placement: "above",
      top: trigger.top - POPOVER_GAP - popover.height,
    };
  }

  if (popover.height <= below) {
    return {
      left: clampedLeft,
      maxHeight: below,
      placement: "below",
      top: trigger.bottom + POPOVER_GAP,
    };
  }
  if (popover.height <= above) {
    return {
      left: clampedLeft,
      maxHeight: above,
      placement: "above",
      top: trigger.top - POPOVER_GAP - popover.height,
    };
  }

  const availableHeight = Math.max(0, viewportBottom - viewportTop);
  if (options.alignment === "center") {
    // A centered control stays over its trigger on short screens rather than
    // moving to a side or compressing its contents into the space above it.
    return {
      left: clampedLeft,
      maxHeight: availableHeight,
      placement: "above",
      top: clamp(
        trigger.top - POPOVER_GAP - popover.height,
        viewportTop,
        viewportBottom - Math.min(popover.height, availableHeight),
      ),
    };
  }
  const sideTop = clamp(
    trigger.top,
    viewportTop,
    viewportBottom - Math.min(popover.height, availableHeight),
  );
  if (popover.width <= left || popover.width <= right) {
    const useLeft =
      popover.width <= left && (popover.width > right || left > right);
    return useLeft
      ? {
          left: trigger.left - POPOVER_GAP - popover.width,
          maxHeight: availableHeight,
          placement: "left",
          top: sideTop,
        }
      : {
          left: trigger.right + POPOVER_GAP,
          maxHeight: availableHeight,
          placement: "right",
          top: sideTop,
        };
  }

  const useAbove = above > below;
  return {
    left: clampedLeft,
    maxHeight: useAbove ? above : below,
    placement: useAbove ? "above" : "below",
    top: useAbove ? viewportTop : trigger.bottom + POPOVER_GAP,
  };
}

function clamp(value: number, minimum: number, maximum: number): number {
  if (maximum < minimum) return minimum;
  return Math.min(Math.max(value, minimum), maximum);
}
