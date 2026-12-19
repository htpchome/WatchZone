import type { SwipeTransition } from "../../api/swipe-navigation";
import { reducedMotionRequested } from "../../ui/motion";
import { animateViewSnapshots } from "../../ui/motion/view";
import {
  exposeDashboardTransitionPart,
  navigateToDashboardView,
} from "./home-assistant-dashboard";
import {
  dashboardTransitionPart,
  dashboardTransitionStyles,
} from "./view-transition.styles";

// Give a warm view time to mount, then let Home Assistant paint a cold view normally.
const VIEW_MOUNT_TIMEOUT_MS = 120;
const CLIP_PROPERTY = "--wzc-dashboard-transition-clip";

interface SwipeTransitionRun {
  readonly from: string;
  readonly destination: string;
  cleanup(): void;
  finishMount?: () => void;
  stopAnimation?: () => void;
}

/** Holds browser snapshots of dashboard content for one committed swipe. */
export class DashboardViewTransition {
  private _run?: SwipeTransitionRun;

  public navigate(
    container: HTMLElement,
    destination: string,
    effect: Exclude<SwipeTransition, "instant">,
    direction: 1 | -1,
    allowed: () => boolean,
  ): void {
    this.cancel();
    const outgoing = container.querySelector(":scope > hui-view");
    const bounds = container.getBoundingClientRect();
    if (
      !document.startViewTransition ||
      reducedMotionRequested() ||
      !outgoing ||
      bounds.width === 0
    ) {
      navigateToDashboardView(destination);
      return;
    }

    const root = container.getRootNode();
    const header =
      root instanceof ShadowRoot
        ? (root.querySelector(".header")?.getBoundingClientRect().bottom ?? 0)
        : 0;
    const right = Math.max(
      0,
      document.documentElement.clientWidth - bounds.right,
    );
    const top = Math.max(0, header, bounds.top);
    const left = Math.max(0, bounds.left);
    const clip = `inset(${top}px ${right}px 0 ${left}px)`;
    // Firefox accepts the part's CSS name but drops it across nested shadow roots.
    const rootCapture = /Firefox\//u.test(navigator.userAgent);
    const reveal: readonly [string, string] | undefined =
      rootCapture && effect === "slide"
        ? [
            direction > 0
              ? `inset(${top}px ${right}px 0 ${bounds.right}px)`
              : `inset(${top}px ${right + bounds.width}px 0 ${left}px)`,
            clip,
          ]
        : undefined;
    const releasePart = rootCapture
      ? undefined
      : exposeDashboardTransitionPart(container, dashboardTransitionPart);
    const style = document.createElement("style");
    style.textContent = dashboardTransitionStyles.cssText;
    document.head.append(style);
    const page = document.documentElement;
    if (!rootCapture) page.style.setProperty(CLIP_PROPERTY, clip);

    const run: SwipeTransitionRun = {
      from: location.pathname,
      destination,
      cleanup: () => {
        releasePart?.();
        style.remove();
        if (this._run === run) {
          this._run = undefined;
          page.style.removeProperty(CLIP_PROPERTY);
        }
      },
    };
    this._run = run;

    const commit = () => {
      if (this._run !== run || location.pathname !== run.from || !allowed())
        return false;
      navigateToDashboardView(destination);
      return true;
    };
    const animation = animateViewSnapshots(
      rootCapture ? undefined : container,
      async () => {
        if (!commit()) {
          this.cancelRun(run);
          return;
        }
        await new Promise<void>((resolve) => {
          const finish = () => {
            observer.disconnect();
            window.clearTimeout(timeout);
            run.finishMount = undefined;
            resolve();
          };
          const observer = new MutationObserver(ready);
          const timeout = window.setTimeout(() => {
            this.cancelRun(run);
          }, VIEW_MOUNT_TIMEOUT_MS);
          run.finishMount = finish;
          observer.observe(container, { childList: true, subtree: true });
          ready();

          function ready() {
            const view = container.querySelector(":scope > hui-view");
            if (view && view !== outgoing && view.firstElementChild) finish();
          }
        });
      },
      effect,
      direction,
      reveal,
    );
    void animation.then(
      (controls) => {
        if (this._run !== run) {
          controls.cancel();
          return;
        }
        run.stopAnimation = () => controls.cancel();
        void controls.finished.then(run.cleanup, run.cleanup);
      },
      () => {
        commit();
        run.cleanup();
      },
    );
  }

  public locationChanged(path: string): void {
    if (this._run?.destination !== path) this.cancel();
  }

  public cancel(): void {
    if (this._run) this.cancelRun(this._run);
  }

  private cancelRun(run: SwipeTransitionRun): void {
    if (this._run !== run) return;
    run.finishMount?.();
    run.stopAnimation?.();
    run.cleanup();
  }
}
