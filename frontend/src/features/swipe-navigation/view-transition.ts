import type { SwipeTransition } from "../../api/swipe-navigation";
import { OwnedMotion, reducedMotionRequested } from "../../ui/motion";

const VIEW_MOUNT_TIMEOUT_MS = 1500;
const DASHBOARD_TRANSITION_DURATION = 0.28;
const SLIDE_DISTANCE = 40;

/** Watches for Home Assistant to replace the view after a committed swipe. */
export class DashboardViewTransition {
  private readonly _motion = new OwnedMotion();
  private _destination?: string;
  private _cleanup?: () => void;

  public prepare(
    container: HTMLElement,
    destination: string,
    transition: Exclude<SwipeTransition, "instant">,
    direction: 1 | -1,
  ): void {
    this.cancel();
    if (reducedMotionRequested()) return;

    const outgoing = container.querySelector(":scope > hui-view");
    if (!outgoing) return;
    this._destination = destination;

    const observer = new MutationObserver(() => {
      if (location.pathname !== destination || !container.isConnected) {
        this.cancel();
        return;
      }
      const view = container.querySelector<HTMLElement>(":scope > hui-view");
      if (
        !view ||
        view === outgoing ||
        !view.firstElementChild ||
        !view.getClientRects().length
      )
        return;

      this._cleanup?.();
      if (reducedMotionRequested()) {
        this.cancel();
        return;
      }

      const slide = transition === "slide";
      const computed = getComputedStyle(view);
      const opacity = Number(computed.opacity);
      const left = Number.parseFloat(computed.marginLeft) || 0;
      const right = Number.parseFloat(computed.marginRight) || 0;
      const offset = direction * SLIDE_DISTANCE;
      const properties: [HTMLElement, string][] = slide
        ? [
            [view, "margin-left"],
            [view, "margin-right"],
            [container, "overflow-x"],
          ]
        : [[view, "opacity"]];
      const previous = properties.map(([element, property]) => ({
        element,
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property),
      }));
      const restore = () => {
        for (const { element, property, value, priority } of previous)
          element.style.setProperty(property, value, priority);
      };
      this._cleanup = restore;
      // Keep the slide inside Home Assistant's existing view viewport.
      if (slide && getComputedStyle(container).overflowX === "visible")
        container.style.overflowX = "clip";
      // Opposite margins preserve the view's width without changing
      // the containing block for fixed-position dashboard controls.
      this._motion.start(
        view,
        slide
          ? {
              marginLeft: [`${left + offset}px`, `${left}px`],
              marginRight: [`${right - offset}px`, `${right}px`],
            }
          : { opacity: [opacity * 0.3, opacity] },
        {
          duration: DASHBOARD_TRANSITION_DURATION,
          ease: slide ? "easeInOut" : "linear",
          onComplete: () => {
            if (this._cleanup === restore) this.cancel();
          },
        },
      );
    });
    const timeout = window.setTimeout(
      () => this.cancel(),
      VIEW_MOUNT_TIMEOUT_MS,
    );
    this._cleanup = () => {
      observer.disconnect();
      window.clearTimeout(timeout);
    };
    observer.observe(container, { childList: true, subtree: true });
  }

  public locationChanged(path: string): void {
    if (this._destination !== path) this.cancel();
  }

  public cancel(): void {
    this._motion.cancel();
    this._cleanup?.();
    this._cleanup = undefined;
    this._destination = undefined;
  }
}
