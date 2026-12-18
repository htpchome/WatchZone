import {
  motionDurations,
  motionEasings,
  OwnedMotion,
  reducedMotionRequested,
} from "../../ui/motion";

const VIEW_MOUNT_TIMEOUT_MS = 1500;

/** Watches for Home Assistant to replace the view after a committed swipe. */
export class DashboardViewTransition {
  private readonly _motion = new OwnedMotion();
  private _destination?: string;
  private _cleanup?: () => void;

  public prepare(container: Element, destination: string): void {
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

      const opacity = Number(getComputedStyle(view).opacity);
      const inlineOpacity = view.style.getPropertyValue("opacity");
      const priority = view.style.getPropertyPriority("opacity");
      const restore = () =>
        view.style.setProperty("opacity", inlineOpacity, priority);
      this._cleanup = restore;
      this._motion.start(
        view,
        { opacity: [opacity * 0.7, opacity] },
        {
          duration: motionDurations.standard,
          ease: motionEasings.standard,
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
