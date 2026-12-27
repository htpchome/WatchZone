import type { ReactiveController, ReactiveControllerHost } from "lit";
import type Swiper from "swiper";
import type { SlideTransition } from "../../../core/config";
import {
  animateElement,
  type MotionAnimation,
  motionDurations,
  motionEasings,
  reducedMotionRequested,
} from "../../../ui/motion";

import {
  CAMERA_CAROUSEL_NAVIGATION_HEIGHT_RATIO,
  CAMERA_CAROUSEL_NAVIGATION_MAX_SIZE_PX,
  CAMERA_CAROUSEL_NAVIGATION_MIN_SIZE_PX,
  CAMERA_CAROUSEL_SLIDE_GAP_PX,
} from "./constants";

/** Owns the camera-local Swiper instance without owning slides or selection. */
export class CameraCarouselController implements ReactiveController {
  private _activeIndex = 0;
  private readonly _animations = new Set<MotionAnimation>();
  private readonly _boundaryElements = new Set<HTMLElement>();
  private _boundaryTarget?: number;
  private _container?: HTMLElement;
  private _generation = 0;
  private _slideCount = 0;
  private _interactionLocked = false;
  private _nativeFullscreenActive = false;
  private _syncingGeometry = false;
  private _resizeFrame?: number;
  private _resizeObserver?: ResizeObserver;
  private _swiper?: Swiper;
  private _touchOriginIndex?: number;
  private _touchDragging = false;
  private _transitionGeneration = 0;
  private _transition: SlideTransition = "slide";

  public constructor(
    private readonly _host: ReactiveControllerHost & HTMLElement,
    private readonly _onSelectionChanged?: (
      index: number,
      settled: boolean,
    ) => void,
  ) {
    _host.addController(this);
  }

  public observe(
    container: HTMLElement | undefined,
    slideCount: number,
    activeIndex = 0,
    transition: SlideTransition = "slide",
  ): void {
    const normalizedCount = Math.max(0, Math.trunc(slideCount));
    this._activeIndex = Math.max(
      0,
      Math.min(normalizedCount - 1, Math.trunc(activeIndex)),
    );
    if (this._container === container && this._transition === transition) {
      if (normalizedCount !== this._slideCount) {
        this._replaceContainer(container, normalizedCount);
        return;
      }
      if (
        this._swiper &&
        !this._swiper.destroyed &&
        this._boundaryTarget !== this._activeIndex &&
        this._swiper.activeIndex !== this._activeIndex
      ) {
        this._swiper.slideTo(this._activeIndex, 0, false);
      }
      const generation = this._generation;
      queueMicrotask(() => {
        if (generation !== this._generation) return;
        const swiper = this._swiper;
        if (
          container &&
          swiper &&
          !swiper.destroyed &&
          (swiper.width !== container.clientWidth ||
            swiper.height !== container.clientHeight)
        )
          this._syncSlideGeometry();
      });
      return;
    }
    this._transition = transition;
    this._replaceContainer(container, normalizedCount);
  }

  public hostConnected(): void {
    this._onSelectionChanged?.(this._activeIndex, true);
    this._host.requestUpdate();
  }

  public hostDisconnected(): void {
    this._replaceContainer(undefined, 0);
  }

  public next(): void {
    if (this._slideCount < 2) return;
    this.select((this._activeIndex + 1) % this._slideCount);
  }

  public previous(): void {
    if (this._slideCount < 2) return;
    this.select((this._activeIndex - 1 + this._slideCount) % this._slideCount);
  }

  public select(index: number, fadeFromOpacities?: readonly number[]): void {
    const next = Math.max(0, Math.min(this._slideCount - 1, Math.trunc(index)));
    if (next === this._activeIndex) {
      this._onSelectionChanged?.(next, true);
      return;
    }
    if (
      this._swiper &&
      !this._swiper.destroyed &&
      this._transition === "slide" &&
      this._isBoundaryMove(this._activeIndex, next)
    ) {
      this._animateBoundarySelection(this._swiper, next);
      return;
    }
    this._activeIndex = next;
    if (this._swiper && !this._swiper.destroyed) {
      if (this._swiper.activeIndex === next) {
        this._onSelectionChanged?.(next, true);
        return;
      }
      const fromIndex = this._swiper.activeIndex;
      const fromTransform = getComputedStyle(this._swiper.wrapperEl).transform;
      this._swiper.slideTo(next, 0, false);
      this._onSelectionChanged?.(next, false);
      this._animateSelection(
        this._swiper,
        fromIndex,
        next,
        next,
        fromTransform,
        fadeFromOpacities,
      );
      return;
    }
    this._onSelectionChanged?.(next, true);
  }

  public setInteractionLocked(locked: boolean): void {
    if (this._interactionLocked === locked) return;
    this._interactionLocked = locked;
    this._syncInteraction();
  }

  public setNativeFullscreenActive(active: boolean): void {
    if (active === this._nativeFullscreenActive) {
      if (!active) this._scheduleResizeSync();
      return;
    }
    this._nativeFullscreenActive = active;
    if (active) {
      if (this._resizeFrame !== undefined)
        cancelAnimationFrame(this._resizeFrame);
      this._resizeFrame = undefined;
      return;
    }
    this._scheduleResizeSync();
  }

  private _replaceContainer(
    container: HTMLElement | undefined,
    slideCount: number,
  ): void {
    const generation = ++this._generation;
    this._destroy();
    this._container = container;
    this._slideCount = slideCount;
    this._syncInteractionClass();
    if (container) {
      this._observeSize();
      void this._initialize(container, generation);
    }
  }

  private async _initialize(
    container: HTMLElement,
    generation: number,
  ): Promise<void> {
    try {
      const { default: SwiperConstructor } = await import("swiper");
      const fadeModule =
        this._transition === "fade"
          ? (await import("swiper/modules")).EffectFade
          : undefined;
      if (generation !== this._generation || this._container !== container)
        return;
      this._swiper = new SwiperConstructor(container, {
        allowTouchMove: this._canMove(),
        effect: this._transition === "fade" ? "fade" : "slide",
        fadeEffect: { crossFade: true },
        initialSlide: this._activeIndex,
        modules: fadeModule ? [fadeModule] : [],
        nested: true,
        noSwiping: true,
        noSwipingClass: "swiper-no-swiping",
        on: {
          touchStart: (swiper) => {
            this._touchOriginIndex = swiper.activeIndex;
            this._touchDragging = false;
          },
          sliderFirstMove: () => {
            this._touchDragging = true;
            this._cancelAnimations();
          },
          slideChange: (swiper) => {
            if (this._syncingGeometry) return;
            const selectionChanged = swiper.activeIndex !== this._activeIndex;
            // Camera-bar selection updates the requested index before Swiper
            // performs its zero-duration DOM synchronization. That internal
            // slideChange is already settled and must not replace the shared
            // selection state with a transition that can never end.
            if (selectionChanged) {
              this._activeIndex = swiper.activeIndex;
              this._onSelectionChanged?.(swiper.activeIndex, false);
              if (!this._touchDragging) {
                this._animateSelection(
                  swiper,
                  swiper.previousIndex,
                  swiper.activeIndex,
                  swiper.activeIndex,
                );
              }
            }
          },
          touchEnd: (swiper) => {
            const origin = this._touchOriginIndex;
            if (!this._touchDragging || origin === undefined) {
              this._touchOriginIndex = undefined;
              return;
            }
            const fromTransform = getComputedStyle(swiper.wrapperEl).transform;
            const opacities =
              this._transition === "fade"
                ? swiper.slides.map((slide) =>
                    Number(getComputedStyle(slide).opacity),
                  )
                : undefined;
            const target =
              Math.abs(swiper.touches.diff) >= 20 &&
              swiper.swipeDirection === "prev" &&
              origin === 0
                ? this._slideCount - 1
                : Math.abs(swiper.touches.diff) >= 20 &&
                    swiper.swipeDirection === "next" &&
                    origin === this._slideCount - 1
                  ? 0
                  : undefined;
            // Swiper snaps synchronously after touchEnd. Settle from the
            // finger's last position once that zero-duration snap has finished.
            queueMicrotask(() => {
              this._touchDragging = false;
              this._touchOriginIndex = undefined;
              if (swiper.destroyed || swiper !== this._swiper) return;
              if (target !== undefined) {
                this._animateBoundarySelection(swiper, target, opacities);
              } else {
                this._animateSelection(
                  swiper,
                  origin,
                  swiper.activeIndex,
                  swiper.activeIndex,
                  fromTransform,
                  opacities,
                );
              }
            });
          },
        },
        resizeObserver: false,
        spaceBetween: CAMERA_CAROUSEL_SLIDE_GAP_PX,
        speed: 0,
        touchStartPreventDefault: false,
        updateOnWindowResize: false,
        watchOverflow: true,
      });
    } catch {
      // The structural single-slide fallback remains fully usable without JS.
    }
  }

  private _syncInteractionClass(): void {
    this._container?.classList.toggle(
      "camera-carousel-interactive",
      this._slideCount > 1,
    );
  }

  private _canMove(): boolean {
    return this._slideCount > 1 && !this._interactionLocked;
  }

  private _syncInteraction(): void {
    this._syncInteractionClass();
    if (!this._swiper || this._swiper.destroyed) return;
    this._swiper.allowTouchMove = this._canMove();
    this._swiper.params.allowTouchMove = this._canMove();
  }

  private _isBoundaryMove(fromIndex: number, toIndex: number): boolean {
    return (
      this._slideCount > 1 &&
      ((fromIndex === 0 && toIndex === this._slideCount - 1) ||
        (fromIndex === this._slideCount - 1 && toIndex === 0))
    );
  }

  private _animateBoundarySelection(
    swiper: Swiper,
    targetIndex: number,
    fadeFromOpacities?: readonly number[],
  ): void {
    if (this._transition !== "slide") {
      this.select(targetIndex, fadeFromOpacities);
      return;
    }
    this._cancelAnimations();
    const fromIndex = swiper.activeIndex;
    const slides = [...swiper.slides] as HTMLElement[];
    const outgoing = slides[fromIndex];
    const incoming = slides[targetIndex];
    this._activeIndex = targetIndex;
    if (!outgoing || !incoming || reducedMotionRequested()) {
      swiper.slideTo(targetIndex, 0, false);
      this._onSelectionChanged?.(targetIndex, true);
      return;
    }

    const outgoingRect = outgoing.getBoundingClientRect();
    const incomingRect = incoming.getBoundingClientRect();
    const travelDirection = targetIndex === 0 ? -1 : 1;
    const distance = outgoingRect.width + CAMERA_CAROUSEL_SLIDE_GAP_PX;
    const incomingStart =
      outgoingRect.left - travelDirection * distance - incomingRect.left;
    const incomingEnd = outgoingRect.left - incomingRect.left;
    const generation = ++this._transitionGeneration;
    const animations: MotionAnimation[] = [];
    let remaining = 2;
    this._boundaryTarget = targetIndex;
    this._boundaryElements.add(outgoing);
    this._boundaryElements.add(incoming);
    this._onSelectionChanged?.(targetIndex, false);

    const complete = () => {
      remaining -= 1;
      if (remaining > 0 || generation !== this._transitionGeneration) return;
      swiper.slideTo(targetIndex, 0, false);
      for (const animation of animations) {
        animation.cancel();
        this._animations.delete(animation);
      }
      this._clearBoundaryElementStyles();
      this._boundaryTarget = undefined;
      this._onSelectionChanged?.(targetIndex, true);
    };
    animations.push(
      animateElement(
        outgoing,
        { transform: ["none", `translateX(${travelDirection * distance}px)`] },
        {
          duration: motionDurations.carousel,
          ease: motionEasings.standard,
          onComplete: complete,
        },
      ),
      animateElement(
        incoming,
        {
          opacity: [1, 1],
          transform: [
            `translateX(${incomingStart}px)`,
            `translateX(${incomingEnd}px)`,
          ],
        },
        {
          duration: motionDurations.carousel,
          ease: motionEasings.standard,
          onComplete: complete,
        },
      ),
    );
    for (const animation of animations) this._animations.add(animation);
  }

  private _animateSelection(
    swiper: Swiper,
    fromIndex: number,
    toIndex: number,
    selectedIndex: number,
    fromTransform?: string,
    fadeFromOpacities?: readonly number[],
  ): void {
    this._cancelAnimations();
    const generation = ++this._transitionGeneration;
    if (this._transition === "none" || reducedMotionRequested()) {
      this._onSelectionChanged?.(selectedIndex, true);
      return;
    }
    const animations: MotionAnimation[] = [];
    const slides = [...swiper.slides] as HTMLElement[];
    const fades = slides.flatMap((slide, index) => {
      const from = fadeFromOpacities?.[index] ?? (index === fromIndex ? 1 : 0);
      const to = index === toIndex ? 1 : 0;
      return from === to ? [] : [{ slide, from, to }];
    });
    let remaining = this._transition === "fade" ? fades.length : 1;
    if (remaining === 0) {
      this._onSelectionChanged?.(selectedIndex, true);
      return;
    }
    const complete = () => {
      remaining -= 1;
      if (remaining > 0 || generation !== this._transitionGeneration) return;
      this._onSelectionChanged?.(selectedIndex, true);
      for (const animation of animations) {
        animation.cancel();
        this._animations.delete(animation);
      }
    };
    if (this._transition === "fade") {
      const duration =
        motionDurations.carousel *
        Math.max(...fades.map(({ from, to }) => Math.abs(to - from)));
      for (const { slide, from, to } of fades) {
        animations.push(
          animateElement(
            slide,
            { opacity: [from, to] },
            {
              duration,
              ease: motionEasings.standard,
              onComplete: complete,
            },
          ),
        );
      }
    } else {
      const wrapper = swiper.wrapperEl;
      const targetTransform = getComputedStyle(wrapper).transform;
      animations.push(
        animateElement(
          wrapper,
          {
            // Swiper can leave the initial, unshifted wrapper at "none".
            transform: [fromTransform ?? targetTransform, targetTransform],
          },
          {
            duration: motionDurations.carousel,
            ease: motionEasings.standard,
            onComplete: complete,
          },
        ),
      );
    }
    for (const animation of animations) this._animations.add(animation);
  }

  private _cancelAnimations(): void {
    this._transitionGeneration += 1;
    if (
      this._boundaryTarget !== undefined &&
      this._swiper &&
      !this._swiper.destroyed
    ) {
      this._swiper.slideTo(this._boundaryTarget, 0, false);
    }
    this._boundaryTarget = undefined;
    for (const animation of this._animations) animation.cancel();
    this._animations.clear();
    this._clearBoundaryElementStyles();
  }

  private _clearBoundaryElementStyles(): void {
    for (const element of this._boundaryElements) {
      element.style.removeProperty("opacity");
      element.style.removeProperty("transform");
    }
    this._boundaryElements.clear();
  }

  private _observeSize(): void {
    this._syncNavigationSize();
    if (typeof ResizeObserver === "undefined") return;
    this._resizeObserver = new ResizeObserver(() => {
      this._scheduleResizeSync();
    });
    this._resizeObserver.observe(this._host);
    if (this._container) this._resizeObserver.observe(this._container);
  }

  private _scheduleResizeSync(): void {
    if (this._nativeFullscreenActive || this._resizeFrame !== undefined) return;
    this._resizeFrame = requestAnimationFrame(() => {
      this._resizeFrame = undefined;
      this._syncSlideGeometry();
      this._syncNavigationSize();
    });
  }

  private _syncSlideGeometry(): void {
    if (this._nativeFullscreenActive) return;
    const swiper = this._swiper;
    if (swiper && !swiper.destroyed) {
      const selected = this._activeIndex;
      const interrupted =
        this._animations.size > 0 || this._boundaryTarget !== undefined;
      this._syncingGeometry = true;
      try {
        if (interrupted) this._cancelAnimations();
        swiper.updateSize();
        swiper.updateSlides();
        swiper.slideTo(selected, 0, false);
      } finally {
        this._syncingGeometry = false;
      }
      if (interrupted) this._onSelectionChanged?.(selected, true);
    }
  }

  private _syncNavigationSize(): void {
    const container = this._container;
    if (!container) return;
    const size = Math.min(
      CAMERA_CAROUSEL_NAVIGATION_MAX_SIZE_PX,
      Math.max(
        CAMERA_CAROUSEL_NAVIGATION_MIN_SIZE_PX,
        container.getBoundingClientRect().height *
          CAMERA_CAROUSEL_NAVIGATION_HEIGHT_RATIO,
      ),
    );
    container.style.setProperty(
      "--wzc-carousel-navigation-icon-size",
      `${size}px`,
    );
  }

  private _destroy(): void {
    this._touchOriginIndex = undefined;
    this._touchDragging = false;
    this._cancelAnimations();
    if (this._resizeFrame !== undefined)
      cancelAnimationFrame(this._resizeFrame);
    this._resizeFrame = undefined;
    this._resizeObserver?.disconnect();
    this._resizeObserver = undefined;
    this._container?.style.removeProperty(
      "--wzc-carousel-navigation-icon-size",
    );
    this._container?.classList.remove("camera-carousel-interactive");
    if (this._swiper && !this._swiper.destroyed) {
      this._swiper.destroy(true, true);
    }
    this._swiper = undefined;
  }
}
