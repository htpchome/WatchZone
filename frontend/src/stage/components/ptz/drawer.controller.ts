import type { ReactiveController, ReactiveControllerHost } from "lit";
import { isMediaFullscreenActive } from "../../../core/fullscreen";
import {
  motionDurations,
  motionEasings,
  OwnedMotion,
} from "../../../ui/motion";
import { PresentationLayerController } from "../../../ui/presentation-layer.controller";

/** Owns the attached drawer's top-layer geometry, dismissal and Motion lifecycle. */
export class PtzDrawerController implements ReactiveController {
  private _element?: HTMLElement;
  private _observer?: ResizeObserver;
  private _frame?: number;
  private _scrollRoot?: Node;
  private _listeningOpener?: HTMLElement;
  private _target = false;
  private _generation = 0;
  private _restoreFocus = false;
  private readonly _motion = new OwnedMotion();
  private readonly _layer: PresentationLayerController;
  public opener?: HTMLElement;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _open: () => boolean,
    private readonly _bounds: () => DOMRectReadOnly | undefined,
    private readonly _side: () => "left" | "right",
    private readonly _close: (restoreFocus: boolean) => void,
  ) {
    this._layer = new PresentationLayerController(_host, this._position);
    _host.addController(this);
  }

  public hostUpdated(): void {
    const element =
      this._host.shadowRoot?.querySelector<HTMLElement>(".ptz-drawer");
    const open = this._open() && element !== null && element !== undefined;
    if (!element) {
      this.hostDisconnected();
      return;
    }
    if (open && this._element !== element) {
      this._retire();
      this._element = element;
      this._layer.activate(element);
      element.showPopover?.();
      this._position();
      window.addEventListener("resize", this._schedule);
      window.addEventListener("scroll", this._schedule, true);
      window.visualViewport?.addEventListener("resize", this._schedule);
      window.visualViewport?.addEventListener("scroll", this._schedule);
      document.addEventListener("pointerdown", this._outside);
      document.addEventListener("keydown", this._keyboard);
      this._listeningOpener = this.opener;
      this._listeningOpener?.addEventListener("keydown", this._keyboard);
      this._scrollRoot = this._host.getRootNode();
      this._scrollRoot.addEventListener("scroll", this._schedule, true);
      if (typeof ResizeObserver === "function") {
        this._observer = new ResizeObserver(this._schedule);
        this._observer.observe(element);
        const card = this._layer.ownerCard;
        if (card) this._observer.observe(card);
      }
    }
    if (!this._element) return;
    this._position();
    if (open === this._target) return;
    const entering = !this._target && !this._element.dataset.presented;
    this._target = open;
    this._element.dataset.presented = "true";
    this._element.inert = !open;
    this._element.style.overflow = "hidden";
    const surface = element.querySelector<HTMLElement>(".drawer-surface");
    if (!surface) return;
    this._motion.stop();
    const placement = element.dataset.placement;
    const hidden =
      placement === "fullscreen"
        ? "translateY(100%)"
        : placement === "below"
          ? "translateY(-100%)"
          : placement === "left"
            ? "translateX(100%)"
            : "translateX(-100%)";
    const start = entering ? hidden : getComputedStyle(surface).transform;
    const target = open ? "translateX(0%)" : hidden;
    const generation = ++this._generation;
    surface.style.transform = target;
    this._motion.start(
      surface,
      { transform: [start, target] },
      {
        duration: motionDurations.layout,
        ease: motionEasings.standard,
        onComplete: () => {
          if (generation !== this._generation) return;
          this._motion.cancel();
          surface.style.transform = target;
          if (open) {
            element.style.overflow = "visible";
            element
              .querySelector<HTMLElement>(".drawer-close")
              ?.focus({ preventScroll: true });
          } else {
            this._retire();
            if (this._restoreFocus && this.opener?.isConnected)
              this.opener.focus({ preventScroll: true });
            this._restoreFocus = false;
          }
        },
      },
    );
  }

  public close(restoreFocus = true): void {
    this._restoreFocus = restoreFocus;
    this._close(restoreFocus);
  }

  public hostDisconnected(): void {
    this._generation++;
    this._motion.cancel();
    this._target = false;
    this.opener = undefined;
    this._restoreFocus = false;
    this._retire();
  }

  private _retire(): void {
    this._observer?.disconnect();
    this._observer = undefined;
    this._layer.deactivate();
    if (this._element?.matches(":popover-open")) this._element.hidePopover();
    this._element?.removeAttribute("data-presented");
    this._element = undefined;
    window.removeEventListener("resize", this._schedule);
    window.removeEventListener("scroll", this._schedule, true);
    window.visualViewport?.removeEventListener("resize", this._schedule);
    window.visualViewport?.removeEventListener("scroll", this._schedule);
    document.removeEventListener("pointerdown", this._outside);
    document.removeEventListener("keydown", this._keyboard);
    this._listeningOpener?.removeEventListener("keydown", this._keyboard);
    this._listeningOpener = undefined;
    this._scrollRoot?.removeEventListener("scroll", this._schedule, true);
    this._scrollRoot = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
  }

  private readonly _outside = (event: PointerEvent): void => {
    if (
      event.composedPath().includes(this._host) ||
      (this.opener && event.composedPath().includes(this.opener))
    )
      return;
    this.close(false);
  };

  private readonly _keyboard = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    this.close();
  };

  private readonly _schedule = (): void => {
    if (this._frame !== undefined) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this._position();
    });
  };

  private readonly _position = (): void => {
    const element = this._element,
      bounds = this._bounds();
    if (!element || !bounds) return;
    const fullscreen = isMediaFullscreenActive();
    const viewport = fullscreen ? undefined : window.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + 16;
    const top = (viewport?.offsetTop ?? 0) + 16;
    const right = left + (viewport?.width ?? window.innerWidth) - 32;
    const bottom = top + (viewport?.height ?? window.innerHeight) - 32;
    const width = Math.min(320, right - left);
    const side = this._side();
    const outside =
      side === "left"
        ? bounds.left - width >= left
        : bounds.right + width <= right;
    const visibleBottom = Math.max(top + 56, Math.min(bounds.bottom, bottom));
    const availableHeight = fullscreen
      ? bottom - top
      : outside
        ? visibleBottom - top
        : Math.max(56, bottom - bounds.bottom);
    element.style.width = `${width}px`;
    element.style.setProperty(
      "--wzc-ptz-drawer-max-block-size",
      `${Math.min(400, availableHeight)}px`,
    );
    const height = element.getBoundingClientRect().height;
    if (fullscreen) {
      element.dataset.placement = "fullscreen";
      Object.assign(element.style, {
        left: `${side === "left" ? left : right - width}px`,
        top: `${bottom - height}px`,
      });
      return;
    }
    const inlinePosition = outside
      ? side === "left"
        ? bounds.left - width
        : bounds.right
      : Math.min(
          right - width,
          Math.max(left, side === "left" ? bounds.left : bounds.right - width),
        );
    element.dataset.placement = outside ? side : "below";
    Object.assign(element.style, {
      left: `${inlinePosition}px`,
      top: `${outside ? visibleBottom - height : bounds.bottom}px`,
    });
  };
}
