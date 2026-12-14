import type { ReactiveController, ReactiveControllerHost } from "lit";
import { PresentationLayerController } from "./presentation-layer.controller";

interface CarouselPlacementOptions {
  readonly requested: boolean;
  readonly anchor: HTMLElement;
  readonly frame: HTMLElement | null;
  readonly outside: boolean;
  readonly setOutside: (outside: boolean) => void;
}

/** Positions the existing frame outside its anchor without moving its content. */
export class CarouselFramePlacementController implements ReactiveController {
  private _frame?: HTMLElement;
  private _observer?: ResizeObserver;
  private _anchor?: HTMLElement;
  private _scheduled?: number;
  private _listening = false;
  private readonly _scrollRoots: Node[] = [];
  private readonly _layer: PresentationLayerController;

  constructor(
    private readonly _host: HTMLElement & ReactiveControllerHost,
    private readonly _options: () => CarouselPlacementOptions,
  ) {
    this._layer = new PresentationLayerController(_host, this._position);
    _host.addController(this);
  }

  hostUpdated(): void {
    const options = this._options();
    if (!options.requested || !options.frame) {
      options.setOutside(false);
      this.hostDisconnected();
      return;
    }
    this._frame = options.frame;
    if (!this._listening) {
      this._listening = true;
      window.addEventListener("resize", this._schedule);
      window.visualViewport?.addEventListener("resize", this._schedule);
      window.visualViewport?.addEventListener("scroll", this._schedule);
      let root: Node = this._host.getRootNode();
      while (true) {
        this._scrollRoots.push(root);
        root.addEventListener("scroll", this._schedule, true);
        if (!(root instanceof ShadowRoot)) break;
        root = root.host.getRootNode();
      }
    }
    if (this._anchor !== options.anchor) {
      this._observer?.disconnect();
      this._anchor = options.anchor;
      if (typeof ResizeObserver === "function") {
        this._observer = new ResizeObserver(this._schedule);
        this._observer.observe(this._host);
        if (this._anchor !== this._host) this._observer.observe(this._anchor);
      }
    }
    this._position();
  }

  hostDisconnected(): void {
    this._clearSurface();
    this._observer?.disconnect();
    this._observer = undefined;
    this._anchor = undefined;
    this._frame = undefined;
    if (this._scheduled !== undefined) cancelAnimationFrame(this._scheduled);
    this._scheduled = undefined;
    window.removeEventListener("resize", this._schedule);
    window.visualViewport?.removeEventListener("resize", this._schedule);
    window.visualViewport?.removeEventListener("scroll", this._schedule);
    for (const root of this._scrollRoots)
      root.removeEventListener("scroll", this._schedule, true);
    this._scrollRoots.length = 0;
    this._listening = false;
  }

  private _clearSurface(): void {
    this._layer.deactivate();
    if (this._frame?.matches(":popover-open")) this._frame.hidePopover();
    for (const property of ["left", "top", "width", "height"])
      this._frame?.style.removeProperty(property);
  }

  private readonly _schedule = (): void => {
    if (this._scheduled !== undefined || !this._frame) return;
    this._scheduled = requestAnimationFrame(() => {
      this._scheduled = undefined;
      this._position();
    });
  };

  private _measureWidth(
    frame: HTMLElement,
    anchorWidth: number,
  ): readonly [number, number] {
    const panel = frame.querySelector<HTMLElement>(".panel");
    const edge = frame.querySelector<HTMLElement>(".edge");
    if (!panel || !edge) return [0, 0];
    const restores: (() => void)[] = [];
    const temporarily = (
      element: HTMLElement,
      property: string,
      value: string,
    ) => {
      const previous = element.style.getPropertyValue(property);
      const priority = element.style.getPropertyPriority(property);
      element.style.setProperty(property, value, "important");
      restores.push(() => {
        element.style.removeProperty(property);
        if (previous) element.style.setProperty(property, previous, priority);
      });
    };
    temporarily(frame, "width", `${anchorWidth}px`);
    // Hidden panels still need used CSS geometry (including %, rem and calc).
    // Reveal only for this synchronous measurement; never replace their content.
    if (!frame.getClientRects().length) {
      temporarily(frame, "visibility", "hidden");
      temporarily(frame, "display", "block");
      const popover = frame.getAttribute("popover");
      if (popover !== null && !frame.matches(":popover-open")) {
        frame.removeAttribute("popover");
        restores.push(() => frame.setAttribute("popover", popover));
      }
    }
    for (const element of [panel, edge]) {
      if (!element.hidden) continue;
      temporarily(element, "visibility", "hidden");
      element.hidden = false;
      restores.push(() => {
        element.hidden = true;
      });
    }
    const widths: readonly [number, number] = [
      panel.getBoundingClientRect().width,
      edge.getBoundingClientRect().width,
    ];
    for (const restore of restores.reverse()) restore();
    return widths;
  }

  private readonly _position = (): void => {
    const options = this._options();
    const frame = this._frame;
    if (!frame || !options.requested || !this._host.isConnected) return;
    const bounds = options.anchor.getBoundingClientRect();
    const [panel, tabs] = this._measureWidth(frame, bounds.width);
    const outside =
      typeof frame.showPopover === "function" &&
      bounds.width > 0 &&
      bounds.height > 0 &&
      Number.isFinite(panel + tabs) &&
      panel > 0 &&
      tabs > 0 &&
      bounds.left - panel - tabs >=
        (window.visualViewport?.offsetLeft ?? 0) + 8;
    if (outside !== options.outside) {
      if (!outside) this._clearSurface();
      options.setOutside(outside);
      return;
    }
    if (!outside) return;
    Object.assign(frame.style, {
      left: `${bounds.left}px`,
      top: `${bounds.top}px`,
      width: `${bounds.width}px`,
      height: `${bounds.height}px`,
    });
    if (!frame.matches(":popover-open")) {
      this._layer.activate(frame);
      frame.showPopover();
    }
  };
}
