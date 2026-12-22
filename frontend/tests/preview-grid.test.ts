import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PreviewGridController,
  previewGridProfile,
} from "../src/stage/modules/camera-preview/preview-grid.controller";

afterEach(() => vi.unstubAllGlobals());

describe("Preview container column policy", () => {
  it.each([
    [320, 2, true],
    [480, 2, true],
    [481, 3, false],
    [600, 3, false],
    [768, 3, false],
    [769, 3, false],
    [1023, 3, false],
    [1024, 8, false],
    [1279, 8, false],
    [1280, 8, false],
    [1920, 8, false],
  ] as const)(
    "uses the requested limits at %ipx",
    (width, maxColumns, toggle) => {
      expect(previewGridProfile(width)).toMatchObject({
        maxColumns,
        toggle,
      });
    },
  );

  it("keeps per-profile user choices, ignores zero-size detachment and releases its observer", () => {
    let resize: ResizeObserverCallback | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          resize = callback;
        }
        observe = vi.fn();
        disconnect = disconnect;
      },
    );
    const host = Object.assign(document.createElement("div"), {
      addController: vi.fn(),
      removeController: vi.fn(),
      requestUpdate: vi.fn(),
      getBoundingClientRect: () => ({ width: 1100 }) as DOMRect,
      updateComplete: Promise.resolve(true),
    });
    const grid = new PreviewGridController(host);
    grid.configureDefault(4);
    grid.hostConnected();
    expect(grid.columns).toBe(4);
    grid.setColumns(99);
    expect(grid.columns).toBe(8);
    const measure = (width: number) =>
      resize?.(
        [{ contentRect: { width } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    measure(768);
    expect(grid.columns).toBe(3);
    grid.setColumns(2);
    measure(480);
    expect(grid.columns).toBe(2);
    grid.setColumns(0);
    expect(grid.columns).toBe(1);
    measure(0);
    expect(grid.columns).toBe(1);
    measure(1280);
    expect(grid.columns).toBe(4);
    measure(481);
    expect(grid.columns).toBe(2);
    measure(1024);
    expect(grid.columns).toBe(8);
    grid.configureDefault(4);
    expect(grid.columns).toBe(8);
    grid.configureDefault(7);
    expect(grid.columns).toBe(7);
    measure(481);
    expect(grid.columns).toBe(3);
    measure(1280);
    expect(grid.columns).toBe(7);
    grid.hostDisconnected();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
