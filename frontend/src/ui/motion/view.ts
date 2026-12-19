import { animateView, type ViewTransitionBuilder } from "motion";

import { reducedMotionRequested } from "./index";

type SnapshotControls = Parameters<ViewTransitionBuilder["notifyReady"]>[0];

export function animateViewSnapshots(
  viewport: HTMLElement | undefined,
  update: () => Promise<void>,
  effect: "fade" | "slide",
  direction: 1 | -1,
  reveal?: readonly [string, string],
): Promise<SnapshotControls> {
  const slide = effect === "slide";
  const view = animateView(update, {
    duration: reducedMotionRequested() ? 0 : 0.3,
    ease: slide ? "easeInOut" : "linear",
    interrupt: "immediate",
  });
  if (viewport) view.add(viewport).group(false).crop(false);
  view.layout({ duration: 0 });
  const transition = reveal
    ? view.old({ opacity: [1, 1] }).new({ clipPath: [...reveal] })
    : slide
      ? view
          .old({
            transform: ["translateX(0%)", `translateX(${-direction * 100}%)`],
          })
          .new({
            transform: [`translateX(${direction * 100}%)`, "translateX(0%)"],
          })
      : view.old({ opacity: [1, 0] }).new({ opacity: [0, 1] });
  // Motion resolves the builder with the same controls it passes to notifyReady.
  return Promise.resolve(
    transition as unknown as PromiseLike<SnapshotControls>,
  );
}
