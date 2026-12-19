import type { ReactiveController, ReactiveControllerHost } from "lit";
import { PAGED_CAROUSEL_VIEWPORT_EVENT } from "../core/constants";
import { touchDragAxis } from "../core/touch-gesture";
import {
  motionDurations,
  motionEasings,
  reducedMotionRequested,
} from "./motion";
import { OwnedValueMotion } from "./motion/value";

const WHEEL_GESTURE_GAP_MS = 180;
const WHEEL_THRESHOLD_PX = 12;
const WHEEL_LINE_HEIGHT_PX = 16;
const DRAG_START_PX = 8;
const SWIPE_COMMIT_PX = 32;
const SUPPRESSED_CLICK_MS = 500;

export type CarouselOrientation = "vertical" | "horizontal";
export interface PagedCarouselHandle {
  readonly element: HTMLElement;
  readonly previous: boolean;
  readonly next: boolean;
  dismissPreview(): void;
  page(direction: -1 | 1): void;
  setOrientation(orientation: CarouselOrientation): void;
}
export interface PagedCarouselViewportChange {
  readonly element: HTMLElement;
  readonly handle?: PagedCarouselHandle;
}
interface PagedCarouselOptions {
  readonly viewport: () => HTMLElement | null;
  readonly itemSelector: string;
  readonly enabled: () => boolean;
  readonly onManipulation?: () => void;
}
interface Drag {
  readonly id: number;
  readonly origin: number;
  readonly crossOrigin?: number;
  readonly offset: number;
  readonly page: number;
  active: boolean;
}

/** One item-aligned page owner for reusable thumbnail collections. */
export class PagedCarouselController implements ReactiveController {
  private _viewport?: HTMLElement;
  private _orientation: CarouselOrientation = "vertical";
  private _observer?: ResizeObserver;
  private _frame?: number;
  private readonly _motion = new OwnedValueMotion();
  private readonly _tracks = new Set<HTMLElement>();
  private readonly _items = new Set<HTMLElement>();
  private _pageIndex = 0;
  private _pageCount = 1;
  private _pageSize = 1;
  private _stride = 0;
  private _drag?: Drag;
  private _suppressClickUntil = 0;
  private _wheelTimer?: ReturnType<typeof setTimeout>;
  private _wheelDelta = 0;
  private _wheelUsed = false;
  private _published = "";
  private _restorePosition = false;

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _options: PagedCarouselOptions,
  ) {
    _host.addController(this);
  }

  public hostUpdated(): void {
    const viewport = this._options.enabled() ? this._options.viewport() : null;
    if (viewport !== this._viewport) {
      this.hostDisconnected();
      if (!viewport) return;
      this._viewport = viewport;
      this._restorePosition = true;
      viewport.classList.add("wzc-paged-carousel");
      viewport.dataset.carouselOrientation = this._orientation;
      viewport.addEventListener("wheel", this._wheel, { passive: false });
      viewport.addEventListener("pointerdown", this._pointerDown);
      viewport.addEventListener("pointermove", this._pointerMove);
      viewport.addEventListener("pointerup", this._pointerUp);
      viewport.addEventListener("pointercancel", this._pointerCancel);
      viewport.addEventListener("lostpointercapture", this._lostPointerCapture);
      viewport.addEventListener("click", this._click, true);
      viewport.addEventListener("keydown", this._keydown);
      viewport.addEventListener("focusin", this._focusIn);
      if (typeof ResizeObserver === "function") {
        this._observer = new ResizeObserver(this._schedule);
        this._observer.observe(this._host);
        this._observer.observe(viewport);
      }
    }
    this._schedule();
  }

  public hostDisconnected(): void {
    this._motion.cancel();
    this._observer?.disconnect();
    this._observer = undefined;
    if (this._frame !== undefined) cancelAnimationFrame(this._frame);
    this._frame = undefined;
    if (this._wheelTimer !== undefined) clearTimeout(this._wheelTimer);
    this._wheelTimer = undefined;
    this._wheelDelta = 0;
    this._wheelUsed = false;
    const drag = this._drag;
    this._drag = undefined;
    const viewport = this._viewport;
    if (viewport) {
      viewport.removeEventListener("wheel", this._wheel);
      viewport.removeEventListener("pointerdown", this._pointerDown);
      viewport.removeEventListener("pointermove", this._pointerMove);
      viewport.removeEventListener("pointerup", this._pointerUp);
      viewport.removeEventListener("pointercancel", this._pointerCancel);
      viewport.removeEventListener(
        "lostpointercapture",
        this._lostPointerCapture,
      );
      viewport.removeEventListener("click", this._click, true);
      viewport.removeEventListener("keydown", this._keydown);
      viewport.removeEventListener("focusin", this._focusIn);
      if (drag && viewport.hasPointerCapture?.(drag.id))
        viewport.releasePointerCapture(drag.id);
      viewport.classList.remove("wzc-paged-carousel");
      delete viewport.dataset.carouselOrientation;
      viewport.style.removeProperty("--wzc-carousel-tail-size");
      this._dispatch({ element: viewport });
    }
    for (const track of this._tracks)
      track.classList.remove("wzc-paged-carousel-track");
    for (const item of this._items)
      item.classList.remove("wzc-paged-carousel-item");
    this._tracks.clear();
    this._items.clear();
    this._viewport = undefined;
    this._published = "";
  }

  public get orientation(): CarouselOrientation {
    return this._orientation;
  }

  private readonly _schedule = (): void => {
    if (this._frame !== undefined || !this._viewport) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = undefined;
      this._measure();
    });
  };

  private _measure(): void {
    const viewport = this._viewport;
    if (!viewport || !viewport.isConnected) return;
    const items = [
      ...viewport.querySelectorAll<HTMLElement>(this._options.itemSelector),
    ];
    const currentItems = new Set(items);
    const currentTracks = new Set(
      items.flatMap((item) => (item.parentElement ? [item.parentElement] : [])),
    );
    for (const item of this._items) {
      if (currentItems.has(item)) continue;
      item.classList.remove("wzc-paged-carousel-item");
      this._items.delete(item);
    }
    for (const track of this._tracks) {
      if (currentTracks.has(track)) continue;
      track.classList.remove("wzc-paged-carousel-track");
      this._tracks.delete(track);
    }
    for (const item of items) {
      item.classList.add("wzc-paged-carousel-item");
      this._items.add(item);
      const track = item.parentElement;
      if (track) {
        track.classList.add("wzc-paged-carousel-track");
        this._tracks.add(track);
      }
    }
    const offsetBeforeMeasure = this._position();
    viewport.style.removeProperty("--wzc-carousel-tail-size");
    const first = items[0];
    const vertical = this._orientation === "vertical";
    const available = vertical ? viewport.clientHeight : viewport.clientWidth;
    const viewportStyle = getComputedStyle(viewport);
    const blockPadding =
      (Number.parseFloat(viewportStyle.paddingTop) || 0) +
      (Number.parseFloat(viewportStyle.paddingBottom) || 0);
    const inlinePadding =
      (Number.parseFloat(viewportStyle.paddingLeft) || 0) +
      (Number.parseFloat(viewportStyle.paddingRight) || 0);
    const padding = vertical ? blockPadding : inlinePadding;
    const box = first?.getBoundingClientRect();
    const extent = box ? (vertical ? box.height : box.width) : 0;
    if (available <= 0 || (first && extent <= 0)) {
      this._restorePosition = true;
      return;
    }
    if (!first) {
      this._pageCount = 1;
      this._pageIndex = 0;
      this._publish();
      return;
    }
    const trackStyle = getComputedStyle(first.parentElement!);
    const gap =
      Number.parseFloat(vertical ? trackStyle.rowGap : trackStyle.columnGap) ||
      0;
    const stride = extent + gap;
    const count = Number(first.getAttribute("aria-setsize")) || items.length;
    const pageSize = Math.max(
      1,
      Math.floor((available - padding + gap) / stride),
    );
    const pageCount = Math.max(1, Math.ceil(count / pageSize));
    const oldFirst = this._pageIndex * this._pageSize;
    const nextPage = Math.min(pageCount - 1, Math.floor(oldFirst / pageSize));
    const changed =
      this._pageSize !== pageSize ||
      this._pageCount !== pageCount ||
      Math.abs(this._stride - stride) > 0.5;
    this._pageSize = pageSize;
    this._pageCount = pageCount;
    this._stride = stride;
    this._pageIndex = nextPage;
    const contentSize = vertical ? viewport.scrollHeight : viewport.scrollWidth;
    const lastOffset = (pageCount - 1) * pageSize * stride;
    viewport.style.setProperty(
      "--wzc-carousel-tail-size",
      `${Math.max(0, lastOffset + available - contentSize)}px`,
    );
    if ((changed || this._restorePosition) && !this._drag) {
      this._restorePosition = false;
      this._motion.cancel();
      this._write(this._pageIndex * pageSize * stride);
    } else {
      // Temporarily removing trailing space can clamp a browser's native
      // scroll offset; retain the in-flight or settled position after sizing.
      this._write(offsetBeforeMeasure);
    }
    this._publish();
  }

  private readonly _setOrientation = (
    orientation: CarouselOrientation,
  ): void => {
    if (orientation === this._orientation) return;
    this._motion.cancel();
    const drag = this._drag;
    this._drag = undefined;
    if (drag?.active) {
      this._suppressClickUntil = performance.now() + SUPPRESSED_CLICK_MS;
      if (this._viewport?.hasPointerCapture?.(drag.id))
        this._viewport.releasePointerCapture(drag.id);
    }
    this._write(0);
    this._orientation = orientation;
    this._restorePosition = true;
    this._host.requestUpdate();
    if (this._viewport)
      this._viewport.dataset.carouselOrientation = orientation;
    this._schedule();
  };

  private readonly _page = (direction: -1 | 1): void => {
    this._goTo(this._pageIndex + direction);
  };

  private _goTo(index: number): void {
    if (!this._viewport) return;
    this._options.onManipulation?.();
    this._motion.cancel();
    this._pageIndex = Math.max(0, Math.min(this._pageCount - 1, index));
    const target = this._pageIndex * this._pageSize * this._stride;
    const from = this._position();
    this._publish();
    if (Math.abs(target - from) < 0.5 || reducedMotionRequested())
      this._write(target);
    else
      this._motion.start(from, target, {
        duration: motionDurations.settle,
        ease: motionEasings.standard,
        onUpdate: (value) => this._write(value),
      });
  }

  private _position(): number {
    return this._orientation === "vertical"
      ? (this._viewport?.scrollTop ?? 0)
      : (this._viewport?.scrollLeft ?? 0);
  }
  private _write(value: number): void {
    if (!this._viewport) return;
    if (this._orientation === "vertical") this._viewport.scrollTop = value;
    else this._viewport.scrollLeft = value;
  }
  private _coordinate(event: PointerEvent): number {
    return this._orientation === "vertical" ? event.clientY : event.clientX;
  }

  private _crossCoordinate(event: PointerEvent): number {
    return this._orientation === "vertical" ? event.clientX : event.clientY;
  }

  private readonly _wheel = (event: WheelEvent): void => {
    if (event.ctrlKey || this._nativeInput(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (this._wheelTimer !== undefined) clearTimeout(this._wheelTimer);
    this._wheelTimer = setTimeout(() => {
      this._wheelUsed = false;
      this._wheelDelta = 0;
      this._wheelTimer = undefined;
    }, WHEEL_GESTURE_GAP_MS);
    if (this._wheelUsed) return;
    const unit =
      event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? WHEEL_LINE_HEIGHT_PX
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? this._orientation === "vertical"
            ? (this._viewport?.clientHeight ?? 1)
            : (this._viewport?.clientWidth ?? 1)
          : 1;
    this._wheelDelta +=
      unit *
      (this._orientation === "horizontal" &&
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY);
    if (Math.abs(this._wheelDelta) < WHEEL_THRESHOLD_PX) return;
    this._wheelUsed = true;
    this._page(this._wheelDelta > 0 ? 1 : -1);
  };

  private readonly _pointerDown = (event: PointerEvent): void => {
    if (!event.isPrimary || event.button !== 0) return;
    this._suppressClickUntil = 0;
    if (
      this._nativeInput(event) ||
      (event.target as Element).closest(
        "button:not(.tile-player), input, select, textarea, a, summary",
      )
    )
      return;
    this._drag = {
      id: event.pointerId,
      origin: this._coordinate(event),
      crossOrigin:
        event.pointerType === "touch" || this._orientation === "vertical"
          ? this._crossCoordinate(event)
          : undefined,
      offset: this._position(),
      page: this._pageIndex,
      active: false,
    };
  };
  private readonly _pointerMove = (event: PointerEvent): void => {
    const drag = this._drag;
    if (!drag || drag.id !== event.pointerId) return;
    const distance = this._coordinate(event) - drag.origin;
    if (!drag.active) {
      if (drag.crossOrigin !== undefined) {
        const crossDistance = this._crossCoordinate(event) - drag.crossOrigin;
        const axis =
          this._orientation === "vertical"
            ? touchDragAxis(crossDistance, distance)
            : touchDragAxis(distance, crossDistance);
        if (!axis) return;
        if (axis !== this._orientation) {
          this._drag = undefined;
          return;
        }
      } else if (Math.abs(distance) < DRAG_START_PX) return;
    }
    event.preventDefault();
    if (!drag.active) {
      drag.active = true;
      this._motion.cancel();
      this._options.onManipulation?.();
      this._viewport?.setPointerCapture?.(event.pointerId);
    }
    this._write(
      Math.max(
        0,
        Math.min(
          (this._pageCount - 1) * this._pageSize * this._stride,
          drag.offset - distance,
        ),
      ),
    );
  };
  private readonly _pointerUp = (event: PointerEvent): void =>
    this._finishDrag(event, false);
  private readonly _pointerCancel = (event: PointerEvent): void =>
    this._finishDrag(event, true);
  private readonly _lostPointerCapture = (event: PointerEvent): void => {
    // Touch initially captures on the tile. Moving capture to the viewport
    // dispatches a bubbling loss from the tile without ending the drag.
    if (event.target === this._viewport) this._finishDrag(event, true);
  };
  private _finishDrag(event: PointerEvent, cancelled: boolean): void {
    const drag = this._drag;
    if (!drag || drag.id !== event.pointerId) return;
    this._drag = undefined;
    if (!drag.active) return;
    this._suppressClickUntil = performance.now() + SUPPRESSED_CLICK_MS;
    const distance = this._coordinate(event) - drag.origin;
    const direction =
      !cancelled && Math.abs(distance) >= SWIPE_COMMIT_PX
        ? distance < 0
          ? 1
          : -1
        : 0;
    this._goTo(drag.page + direction);
    if (this._viewport?.hasPointerCapture?.(event.pointerId))
      this._viewport.releasePointerCapture(event.pointerId);
  }
  private readonly _click = (event: MouseEvent): void => {
    if (event.detail === 0 || performance.now() > this._suppressClickUntil)
      return;
    this._suppressClickUntil = 0;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  private readonly _keydown = (event: KeyboardEvent): void => {
    if (this._nativeInput(event)) return;
    const next = this._orientation === "vertical" ? "ArrowDown" : "ArrowRight";
    const previous = this._orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    if (
      ![next, previous, "PageDown", "PageUp", "Home", "End"].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    this._goTo(
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? this._pageCount - 1
          : this._pageIndex +
            (event.key === next || event.key === "PageDown" ? 1 : -1),
    );
  };

  private readonly _focusIn = (event: FocusEvent): void => {
    const viewport = this._viewport;
    if (
      !viewport ||
      this._drag ||
      this._nativeInput(event) ||
      !(event.target instanceof Element)
    )
      return;
    const item = event.target.closest<HTMLElement>(this._options.itemSelector);
    if (!item || !viewport.contains(item)) return;
    const position = Number(item.getAttribute("aria-posinset"));
    const index =
      position > 0
        ? position - 1
        : [...viewport.querySelectorAll(this._options.itemSelector)].indexOf(
            item,
          );
    const page = Math.floor(index / this._pageSize);
    if (index < 0 || page === this._pageIndex) return;
    // Native focus may scroll overflow:hidden after dispatching focusin.
    // Settle its containing page after that default adjustment has finished.
    queueMicrotask(() => {
      if (viewport !== this._viewport || !item.matches(":focus-within")) return;
      this._goTo(page);
    });
  };

  private _nativeInput(event: Event): boolean {
    return (
      event.target instanceof Element &&
      Boolean(
        event.target.closest(
          "details[open], input, select, textarea, [data-carousel-native-input]",
        ),
      )
    );
  }

  private _publish(): void {
    const element = this._viewport;
    if (!element) return;
    const signature = `${this._pageIndex}:${this._pageCount}:${this._orientation}`;
    if (signature === this._published) return;
    this._published = signature;
    this._dispatch({
      element,
      handle: {
        element,
        previous: this._pageIndex > 0,
        next: this._pageIndex < this._pageCount - 1,
        page: this._page,
        dismissPreview: () => this._options.onManipulation?.(),
        setOrientation: this._setOrientation,
      },
    });
  }
  private _dispatch(detail: PagedCarouselViewportChange): void {
    this._host.dispatchEvent(
      new CustomEvent<PagedCarouselViewportChange>(
        PAGED_CAROUSEL_VIEWPORT_EVENT,
        { bubbles: true, composed: true, detail },
      ),
    );
  }
}
