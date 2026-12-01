import { afterEach, describe, expect, it, vi } from "vitest";

import { BottomSheetController } from "../src/ui/bottom-sheet";

describe("bottom sheet controller", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("settles a short drag and dismisses a downward swipe", async () => {
    const surface = document.createElement("section");
    const handle = document.createElement("div");
    handle.className = "wzc-bottom-sheet-handle";
    surface.append(handle);
    document.body.append(surface);
    vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(
      rect(0, 0, 320, 400),
    );

    const captured = new Set<number>();
    handle.setPointerCapture = (pointerId) => captured.add(pointerId);
    handle.hasPointerCapture = (pointerId) => captured.has(pointerId);
    handle.releasePointerCapture = (pointerId) => captured.delete(pointerId);

    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const dismiss = vi.fn();
    const controller = new BottomSheetController(
      () => true,
      () => surface,
      dismiss,
    );

    controller.open();
    await Promise.resolve();
    expect(surface.style.transform).toBe("translateY(0px)");

    controller.handlePointerDown(pointer(handle, 1, 100));
    controller.handlePointerMove(pointer(handle, 1, 140));
    frames.shift()?.(0);
    controller.handlePointerUp(pointer(handle, 1, 140));
    await Promise.resolve();
    expect(dismiss).not.toHaveBeenCalled();
    expect(surface.style.transform).toBe("translateY(0px)");

    controller.handlePointerDown(pointer(handle, 2, 100));
    controller.handlePointerMove(pointer(handle, 2, 230));
    frames.shift()?.(0);
    controller.handlePointerUp(pointer(handle, 2, 230));
    await vi.waitFor(() => expect(dismiss).toHaveBeenCalledOnce());
    expect(surface.style.transform).toBe("");
  });

  it("dismisses immediately when phone-sheet presentation is disabled", () => {
    const dismiss = vi.fn();
    const controller = new BottomSheetController(
      () => false,
      () => null,
      dismiss,
    );

    controller.requestClose();

    expect(dismiss).toHaveBeenCalledOnce();
  });
});

function pointer(
  currentTarget: HTMLElement,
  pointerId: number,
  clientY: number,
): PointerEvent {
  return {
    button: 0,
    clientY,
    currentTarget,
    pointerId,
    preventDefault: vi.fn(),
  } as unknown as PointerEvent;
}

function rect(
  left: number,
  top: number,
  width: number,
  height: number,
): DOMRect {
  return {
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}
