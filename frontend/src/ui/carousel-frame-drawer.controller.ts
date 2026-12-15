import type { LitElement, ReactiveController } from "lit";
import { motionDurations, motionEasings, OwnedMotion } from "./motion";
import { PresentationLayerController } from "./presentation-layer.controller";

export type CarouselFramePlacement =
  "overlay" | "side_drawer" | "bottom_drawer";

const VIEWPORT_INSET = 8;
const BOTTOM_DRAWER_HEIGHT = 210;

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
  private _closing = false;
  private _epoch = 0;

  public constructor(
    private readonly _host: LitElement,
    private readonly _requested: () => CarouselFramePlacement,
    private readonly _open: () => boolean,
    private readonly _setPlacement: (placement: CarouselFramePlacement) => void,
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
      if (!this._geometry) this._retire();
      else if (!this._closing) this._animateClose();
      return;
    }
    if (!this._listenerScope) this._start();
    this._schedule();
  }

  public hostDisconnected(): void {
    this._retire();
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
    if (!frame || !this._open()) return;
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
      const edge = frame.querySelector<HTMLElement>(".edge");
      if (!panel || !edge) return;
      const panelWidth = panel.getBoundingClientRect().width;
      const edgeWidth = edge.getBoundingClientRect().width;
      const width = panelWidth + edgeWidth;
      const rtl = getComputedStyle(this._host).direction === "rtl";
      const available = rtl ? right - anchor.right : anchor.left - left;
      const drawerTop = Math.max(anchor.top, top);
      const height = Math.min(anchor.bottom, bottom) - drawerTop;
      if (!panelWidth || width > available || height <= 0) {
        this._hide();
        return;
      }
      geometry = {
        placement: requested,
        left: rtl ? anchor.right : anchor.left - width,
        top: drawerTop,
        width,
        height,
        start: rtl ? "translateX(-100%)" : "translateX(100%)",
        docked: false,
      };
    } else {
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

    const entering = this._geometry?.placement !== geometry.placement;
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
