import type { LitElement, ReactiveController } from "lit";
import { motionDurations, motionEasings, OwnedMotion } from "./motion";
import { PresentationLayerController } from "./presentation-layer.controller";

export type CarouselFramePlacement =
  "overlay" | "side_drawer" | "bottom_drawer";
export type CarouselFrameSide = "left" | "right";

const VIEWPORT_INSET = 8;
const BOTTOM_DRAWER_HEIGHT = 248;
const MIN_SWIPE_DISTANCE = 42;
const MAX_SWIPE_DISTANCE = 96;

interface DrawerGesture {
  readonly handle: HTMLElement;
  readonly id: number;
  readonly side: boolean;
  readonly direction: 1 | -1;
  readonly start: number;
  readonly extent: number;
  distance: number;
}

interface DrawerGeometry {
  readonly placement: Exclude<CarouselFramePlacement, "overlay">;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly start: string;
  readonly docked: boolean;
}

/** Positions the retained activity surface next to its Stage allocation. */
export class CarouselFrameDrawerController implements ReactiveController {
  private readonly _layer: PresentationLayerController;
  private readonly _motion = new OwnedMotion();
  private _frame?: HTMLElement;
  private _surface?: HTMLElement;
  private _listenerScope?: AbortController;
  private _observer?: ResizeObserver;
  private _cardStyleObserver?: MutationObserver;
  private _positionFrame?: number;
  private _geometry?: DrawerGeometry;
  private _gesture?: DrawerGesture;
  private _dragFrame?: number;
  private _closing = false;
  private _epoch = 0;

  public constructor(
    private readonly _host: LitElement,
    private readonly _requested: () => CarouselFramePlacement,
    private readonly _side: () => CarouselFrameSide,
    private readonly _open: () => boolean,
    private readonly _setPlacement: (placement: CarouselFramePlacement) => void,
    private readonly _dismiss: () => void,
    private readonly _handleVisible: () => boolean,
    private readonly _setSideFits: (fits: boolean) => void,
  ) {
    this._layer = new PresentationLayerController(_host, () =>
      this._position(),
    );
    _host.addController(this);
  }

  public hostUpdated(): void {
    const requested = this._requested();
    if (requested === "overlay") {
      this._retire();
      return;
    }
    if (!this._open()) {
      if (this._geometry) {
        if (!this._closing) this._animateClose();
        return;
      }
      if (requested !== "side_drawer" || !this._handleVisible()) {
        this._retire();
        return;
      }
    }
    if (!this._listenerScope) this._start();
    this._schedule();
  }

  public hostDisconnected(): void {
    this._retire();
  }

  public readonly handlePointerDown = (event: PointerEvent): void => {
    const geometry = this._geometry;
    if (
      !geometry ||
      !this._open() ||
      this._gesture ||
      this._closing ||
      this._frame?.hasAttribute("data-moving") ||
      event.button !== 0
    )
      return;
    const side = geometry.placement === "side_drawer";
    const handle = event.currentTarget as HTMLElement;
    this._gesture = {
      handle,
      id: event.pointerId,
      side,
      direction: side && this._side() === "left" ? 1 : -1,
      start: side ? event.clientX : event.clientY,
      extent: side ? geometry.width : geometry.height,
      distance: 0,
    };
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    this._frame?.setAttribute("data-moving", "true");
  };

  public readonly handlePointerMove = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    gesture.distance = this._dragDistance(gesture, event);
    this._dragFrame ??= window.requestAnimationFrame(() => {
      this._dragFrame = undefined;
      this._writeDrag(gesture);
    });
  };

  public readonly handlePointerUp = (event: PointerEvent): void => {
    const gesture = this._gesture;
    if (!gesture || gesture.id !== event.pointerId) return;
    gesture.distance = this._dragDistance(gesture, event);
    this._writeDrag(gesture);
    this._cancelDrag();
    const threshold = Math.min(
      MAX_SWIPE_DISTANCE,
      Math.max(MIN_SWIPE_DISTANCE, gesture.extent / 4),
    );
    if (gesture.distance >= threshold) this._dismiss();
    else
      this._animate(true, this._surface?.style.transform || "translate(0, 0)");
  };

  public readonly handlePointerCancel = (event: PointerEvent): void => {
    if (this._gesture?.id !== event.pointerId) return;
    this._cancelDrag();
    this._animate(true, this._surface?.style.transform || "translate(0, 0)");
  };

  private _dragDistance(gesture: DrawerGesture, event: PointerEvent): number {
    const position = gesture.side ? event.clientX : event.clientY;
    return Math.min(
      gesture.extent,
      Math.max(0, (position - gesture.start) * gesture.direction),
    );
  }

  private _writeDrag(gesture: DrawerGesture): void {
    if (this._surface)
      this._surface.style.transform = `translate${gesture.side ? "X" : "Y"}(${gesture.distance * gesture.direction}px)`;
  }

  private _cancelDrag(): void {
    const gesture = this._gesture;
    this._gesture = undefined;
    if (this._dragFrame !== undefined) {
      window.cancelAnimationFrame(this._dragFrame);
      this._dragFrame = undefined;
    }
    if (gesture?.handle.hasPointerCapture(gesture.id))
      gesture.handle.releasePointerCapture(gesture.id);
  }

  private _start(): void {
    const frame = this._host.renderRoot.querySelector<HTMLElement>(".frame");
    const surface =
      this._host.renderRoot.querySelector<HTMLElement>(".drawer-surface");
    if (!frame || !surface) return;
    this._frame = frame;
    this._surface = surface;
    const scope = new AbortController();
    this._listenerScope = scope;
    const settings = { signal: scope.signal, passive: true, capture: true };
    window.addEventListener("resize", this._schedule, settings);
    window.addEventListener("scroll", this._schedule, settings);
    window.visualViewport?.addEventListener("resize", this._schedule, settings);
    window.visualViewport?.addEventListener("scroll", this._schedule, settings);
    // Scroll events in nested dashboard shadow roots do not cross the roots.
    let root = this._host.getRootNode();
    while (root instanceof ShadowRoot) {
      root.addEventListener("scroll", this._schedule, settings);
      root = root.host.getRootNode();
    }
    if (typeof ResizeObserver === "function") {
      this._observer = new ResizeObserver(this._schedule);
      this._observer.observe(this._host);
    }
    this._layer.activate(frame);
    const card = this._layer.ownerCard;
    if (card && typeof MutationObserver === "function") {
      this._cardStyleObserver = new MutationObserver(this._schedule);
      this._cardStyleObserver.observe(card, {
        attributes: true,
        attributeFilter: ["style", "class"],
      });
    }
  }

  private readonly _schedule = (): void => {
    if (this._positionFrame !== undefined) return;
    this._positionFrame = window.requestAnimationFrame(() => {
      this._positionFrame = undefined;
      this._position();
    });
  };

  private _position(): void {
    const frame = this._frame;
    if (!frame || (this._closing && !this._open())) return;
    const requested = this._requested();
    if (requested === "overlay") return;

    const anchor = this._host.getBoundingClientRect();
    if (!anchor.width || !anchor.height) {
      this._hide();
      return;
    }
    const viewport = window.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + VIEWPORT_INSET;
    const top = (viewport?.offsetTop ?? 0) + VIEWPORT_INSET;
    const right =
      left + (viewport?.width ?? window.innerWidth) - 2 * VIEWPORT_INSET;
    const bottom =
      top + (viewport?.height ?? window.innerHeight) - 2 * VIEWPORT_INSET;
    let geometry: DrawerGeometry;
    if (requested === "side_drawer") {
      const panel = frame.querySelector<HTMLElement>(".panel");
      const edge = frame.querySelector<HTMLElement>(".edge:not(.opener)");
      if (!panel || !edge) return;
      const panelWidth =
        panel.getBoundingClientRect().width ||
        Number.parseFloat(getComputedStyle(panel).width);
      const edgeWidth =
        edge.getBoundingClientRect().width ||
        Number.parseFloat(getComputedStyle(edge).width);
      const frameStyle = getComputedStyle(frame);
      const gripSize = Number.parseFloat(
        frameStyle.getPropertyValue("--wzc-carousel-drawer-grip-hit-size"),
      );
      const width = panelWidth + edgeWidth + gripSize;
      const opensRight = this._side() === "right";
      const available = opensRight ? right - anchor.right : anchor.left - left;
      const drawerTop = Math.max(anchor.top, top);
      const height = Math.min(anchor.bottom, bottom) - drawerTop;
      const fits = width > 0 && width <= available && height > 0;
      this._setSideFits(fits);
      if (!this._open()) return;
      if (!fits) {
        this._hide();
        return;
      }
      geometry = {
        placement: requested,
        left: opensRight ? anchor.right : anchor.left - width,
        top: drawerTop,
        width,
        height,
        start: opensRight ? "translateX(-100%)" : "translateX(100%)",
        docked: false,
      };
    } else {
      if (!this._open()) return;
      const width = Math.min(anchor.width, right - left);
      const height = Math.min(BOTTOM_DRAWER_HEIGHT, bottom - top);
      const docked = anchor.bottom + height > bottom;
      geometry = {
        placement: requested,
        left: Math.max(left, Math.min(anchor.left, right - width)),
        top: Math.max(
          top,
          Math.min(
            docked ? anchor.bottom - height : anchor.bottom,
            bottom - height,
          ),
        ),
        width,
        height,
        start: "translateY(-100%)",
        docked,
      };
    }

    const entering =
      this._geometry?.placement !== geometry.placement ||
      this._geometry.start !== geometry.start;
    this._geometry = geometry;
    this._setPlacement(geometry.placement);
    if (frame.dataset.docked !== String(geometry.docked)) {
      frame.dataset.docked = String(geometry.docked);
    }
    frame.toggleAttribute(
      "data-join-top",
      requested === "side_drawer" && geometry.top === anchor.top,
    );
    frame.toggleAttribute(
      "data-join-bottom",
      requested === "side_drawer"
        ? geometry.top + geometry.height === anchor.bottom
        : !geometry.docked &&
            geometry.left === anchor.left &&
            geometry.width === anchor.width,
    );
    const properties = {
      "--wzc-carousel-anchor-left": anchor.left,
      "--wzc-carousel-anchor-top": anchor.top,
      "--wzc-carousel-anchor-width": anchor.width,
      "--wzc-carousel-anchor-height": anchor.height,
      "--wzc-carousel-drawer-left": geometry.left - anchor.left,
      "--wzc-carousel-drawer-top": geometry.top - anchor.top,
      "--wzc-carousel-drawer-width": geometry.width,
      "--wzc-carousel-drawer-height": geometry.height,
    };
    for (const [property, value] of Object.entries(properties)) {
      const next = `${value}px`;
      if (frame.style.getPropertyValue(property) !== next) {
        frame.style.setProperty(property, next);
      }
    }
    if (
      typeof frame.showPopover === "function" &&
      !frame.matches(":popover-open")
    ) {
      frame.setAttribute("popover", "manual");
      frame.showPopover();
    }
    if (entering || this._closing) this._animate(true, geometry.start);
  }

  private _animateClose(): void {
    if (this._geometry) this._animate(false, this._geometry.start);
  }

  private _animate(open: boolean, offset: string): void {
    const frame = this._frame;
    const surface = this._surface;
    if (!frame || !surface) return;
    const replacing = this._closing;
    this._cancelDrag();
    this._closing = !open;
    const epoch = ++this._epoch;
    this._motion.stop();
    const start =
      !open || replacing ? getComputedStyle(surface).transform : offset;
    const target = open ? "translate(0, 0)" : offset;
    frame.dataset.moving = "true";
    surface.style.transform = target;
    this._motion.start(
      surface,
      { transform: [start, target] },
      {
        duration: motionDurations.carousel,
        ease: motionEasings.standard,
        onComplete: () => {
          if (epoch !== this._epoch) return;
          this._motion.cancel();
          surface.style.removeProperty("transform");
          delete frame.dataset.moving;
          if (!open) this._retire();
        },
      },
    );
  }

  private _hide(): void {
    this._epoch++;
    this._closing = false;
    this._motion.cancel();
    this._cancelDrag();
    this._surface?.style.removeProperty("transform");
    const frame = this._frame;
    if (frame) {
      if (frame.hasAttribute("popover")) {
        if (frame.matches(":popover-open")) frame.hidePopover();
        frame.removeAttribute("popover");
      }
      delete frame.dataset.moving;
      delete frame.dataset.docked;
    }
    this._geometry = undefined;
    this._setPlacement("overlay");
  }

  private _retire(): void {
    if (!this._listenerScope) return;
    this._hide();
    this._layer.deactivate();
    this._listenerScope.abort();
    this._listenerScope = undefined;
    this._observer?.disconnect();
    this._observer = undefined;
    this._cardStyleObserver?.disconnect();
    this._cardStyleObserver = undefined;
    if (this._positionFrame !== undefined) {
      window.cancelAnimationFrame(this._positionFrame);
      this._positionFrame = undefined;
    }
    this._frame = undefined;
    this._surface = undefined;
  }
}
