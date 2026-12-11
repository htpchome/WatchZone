import type { ReactiveController, ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  MEDIA_OVERLAY_HIDE_DELAY_MS,
  MediaOverlayVisibilityController,
} from "../src/ui/media-overlay/visibility.controller";

class TestHost implements ReactiveControllerHost {
  public readonly controllers: ReactiveController[] = [];
  public readonly updateComplete = Promise.resolve(true);
  public readonly requestUpdate = vi.fn();

  public addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }

  public removeController(controller: ReactiveController): void {
    const index = this.controllers.indexOf(controller);
    if (index >= 0) this.controllers.splice(index, 1);
  }
}

function pointerEvent(
  pointerType: string,
  currentTarget?: HTMLElement,
): PointerEvent {
  return { currentTarget, pointerType } as unknown as PointerEvent;
}

describe("media overlay visibility controller", () => {
  it("keeps explicit surface dismissal hidden through movement and pointer down until a new hover", () => {
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      revealOnPointerDown: false,
    });
    controller.handlePointerEnter(pointerEvent("mouse"));
    controller.toggleFromSurface("pointer");
    expect(controller.visible).toBe(false);
    controller.handlePointerMove(pointerEvent("mouse"));
    controller.handlePointerDown(pointerEvent("mouse"));
    expect(controller.visible).toBe(false);
    controller.handlePointerEnter(pointerEvent("mouse"));
    expect(controller.visible).toBe(true);
  });

  it("toggles completed touch taps and clears dismissal on an explicit reveal", () => {
    const controller = new MediaOverlayVisibilityController(new TestHost());
    controller.toggleFromSurface("touch");
    expect(controller.visible).toBe(true);
    controller.toggleFromSurface("touch");
    expect(controller.visible).toBe(false);
    controller.revealFromTouchGesture();
    expect(controller.visible).toBe(false);
    controller.handlePointerMove(pointerEvent("mouse"));
    expect(controller.visible).toBe(false);
    controller.toggleFromSurface("touch");
    expect(controller.visible).toBe(true);
    controller.toggleFromSurface("touch");
    controller.reveal();
    expect(controller.visible).toBe(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays visible while hovered and settles pointer exit before the next paint", async () => {
    vi.useFakeTimers();
    const host = new TestHost();
    const visibility: boolean[] = [];
    const controller = new MediaOverlayVisibilityController(host, {
      onVisibilityChange: (visible) => visibility.push(visible),
    });

    controller.handlePointerEnter(pointerEvent("mouse"));
    expect(controller.visible).toBe(true);
    expect(controller.sourceVisible).toBe(true);
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS * 2);
    expect(controller.visible).toBe(true);

    controller.handlePointerLeave(pointerEvent("mouse"));
    await Promise.resolve();
    vi.advanceTimersToNextFrame();
    expect(controller.visible).toBe(false);
    expect(controller.sourceVisible).toBe(false);
    expect(host.requestUpdate).toHaveBeenCalledTimes(2);
    expect(visibility).toEqual([true, false]);
  });

  it("uses a cancellable pointer-leave grace period without changing the touch timer", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      hideAfterDelayWhileHovered: true,
      pointerLeaveDelayMs: 1000,
    });
    controller.handlePointerEnter(pointerEvent("mouse"));
    controller.handlePointerLeave(pointerEvent("mouse"));
    vi.advanceTimersToNextFrame();
    vi.advanceTimersByTime(999);
    expect(controller.visible).toBe(true);
    controller.handlePointerEnter(pointerEvent("mouse"));
    vi.advanceTimersByTime(1);
    expect(controller.visible).toBe(true);
    controller.handlePointerLeave(pointerEvent("mouse"));
    vi.advanceTimersToNextFrame();
    vi.advanceTimersByTime(1000);
    expect(controller.visible).toBe(false);
    controller.revealFromTouch();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(controller.visible).toBe(false);
  });

  it("does not flash during the event checkpoint between media exit and a portable-control hold", async () => {
    vi.useFakeTimers();
    const visibility: boolean[] = [];
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      onVisibilityChange: (visible) => visibility.push(visible),
    });
    controller.handlePointerEnter(pointerEvent("mouse"));
    controller.handlePointerLeave(pointerEvent("mouse"));
    await Promise.resolve();
    const release = controller.hold();
    vi.advanceTimersToNextFrame();
    expect(controller.visible).toBe(true);
    expect(visibility).toEqual([true]);
    release();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("can use pointer hover as activity without pinning the overlay open", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      hideAfterDelayWhileHovered: true,
    });

    controller.handlePointerEnter(pointerEvent("mouse"));
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.visible).toBe(true);

    controller.handlePointerMove(pointerEvent("mouse"));
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(controller.visible).toBe(false);
  });

  it("does not hide a delayed-hover overlay while an owner holds it", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      hideAfterDelayWhileHovered: true,
    });
    const release = controller.hold();

    controller.handlePointerEnter(pointerEvent("mouse"));
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS * 2);
    expect(controller.visible).toBe(true);

    release();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("ignores incidental pointer input while interaction is disabled", async () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      hideAfterDelayWhileHovered: true,
    });
    controller.setInteractionEnabled(false);
    const release = controller.hold();

    controller.handlePointerEnter(pointerEvent("mouse"));
    controller.handlePointerLeave(pointerEvent("mouse"));
    await Promise.resolve();
    vi.advanceTimersToNextFrame();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS * 2);
    expect(controller.visible).toBe(true);

    controller.setInteractionEnabled(true);
    release();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("hides a revealed overlay from the timer without an outside action", () => {
    vi.useFakeTimers();
    const host = new TestHost();
    const controller = new MediaOverlayVisibilityController(host);

    controller.reveal();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(controller.visible).toBe(false);
    expect(controller.sourceVisible).toBe(false);
  });

  it("lets touch replace stale hover with the normal hide timer", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.handlePointerEnter(pointerEvent("mouse"));
    controller.revealFromTouch();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);

    expect(controller.visible).toBe(false);
    expect(controller.sourceVisible).toBe(false);
  });

  it("restarts the timer when revealed again while visible", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.reveal();
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    controller.reveal();
    expect(controller.visible).toBe(true);

    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(controller.visible).toBe(false);
  });

  it("does not let pointer-origin focus pin the overlay", async () => {
    vi.useFakeTimers();
    const root = {
      blur: vi.fn(),
      matches: vi.fn(() => true),
    } as unknown as HTMLElement;
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.handlePointerDown(pointerEvent("mouse", root));
    controller.handleFocusIn({ target: root } as unknown as FocusEvent);
    controller.handlePointerLeave(pointerEvent("mouse", root));
    await Promise.resolve();
    vi.advanceTimersToNextFrame();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);

    expect(controller.visible).toBe(false);
  });

  it("keeps keyboard focus inside a nested control shadow root visible", () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    const button = document.createElement("button");
    root.append(button);
    vi.spyOn(button, "matches").mockReturnValue(true);
    const controller = new MediaOverlayVisibilityController(new TestHost(), {
      hideAfterDelayWhileHovered: true,
    });
    controller.handleFocusIn({
      target: host,
      composedPath: () => [button, root, host],
    } as unknown as FocusEvent);
    controller.reveal();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS * 2);
    expect(controller.visible).toBe(true);
    controller.handleFocusOut({
      currentTarget: host,
      relatedTarget: null,
    } as unknown as FocusEvent);
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("cleans up a pending timer on disconnect", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.reveal();
    controller.hostDisconnected();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("reveals an active overlay when its host reconnects", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.hostConnected();
    controller.hostDisconnected();
    expect(controller.visible).toBe(false);

    controller.hostConnected();
    expect(controller.visible).toBe(true);
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("does not reveal an inactive overlay when its host reconnects", () => {
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.hostConnected();
    controller.setActive(false);
    controller.hostDisconnected();
    controller.hostConnected();

    expect(controller.visible).toBe(false);
  });

  it("invalidates stale holds when presentation ownership changes", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());
    const staleRelease = controller.hold();

    controller.setActive(false);
    expect(controller.visible).toBe(false);
    controller.setActive(true);
    const currentRelease = controller.hold();
    staleRelease();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(true);

    currentRelease();
    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS);
    expect(controller.visible).toBe(false);
  });

  it("introduces the source independently, then shares the hide deadline", () => {
    vi.useFakeTimers();
    const controller = new MediaOverlayVisibilityController(new TestHost());

    controller.revealSource();
    expect(controller.sourceVisible).toBe(true);
    expect(controller.visible).toBe(false);

    vi.advanceTimersByTime(MEDIA_OVERLAY_HIDE_DELAY_MS - 1);
    expect(controller.sourceVisible).toBe(true);
    vi.advanceTimersByTime(1);
    expect(controller.sourceVisible).toBe(false);
    expect(controller.visible).toBe(false);
  });
});
