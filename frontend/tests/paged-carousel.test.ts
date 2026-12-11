import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactiveControllerHost } from "lit";
import { PAGED_CAROUSEL_VIEWPORT_EVENT } from "../src/core/constants";
import {
  PagedCarouselController,
  type PagedCarouselHandle,
  type PagedCarouselViewportChange,
} from "../src/ui/paged-carousel.controller";

const controllers: PagedCarouselController[] = [];
function fixture() {
  const host = document.createElement("div") as unknown as HTMLElement &
    ReactiveControllerHost;
  host.addController = vi.fn();
  host.requestUpdate = vi.fn();
  const viewport = document.createElement("div");
  viewport.style.padding = "4px";
  const track = document.createElement("div");
  track.style.rowGap = "8px";
  track.style.columnGap = "8px";
  for (let index = 0; index < 7; index++) {
    const tile = document.createElement("button");
    tile.className = "tile tile-player";
    tile.getBoundingClientRect = () => ({ width: 40, height: 40 }) as DOMRect;
    track.append(tile);
  }
  viewport.append(track);
  host.append(viewport);
  document.body.append(host);
  let available = 100;
  Object.defineProperties(viewport, {
    clientHeight: {
      get: () =>
        Number.parseFloat(
          viewport.style.getPropertyValue("--wzc-carousel-viewport-size"),
        ) || available,
    },
    clientWidth: {
      get: () =>
        Number.parseFloat(
          viewport.style.getPropertyValue("--wzc-carousel-viewport-size"),
        ) || available,
    },
    scrollHeight: {
      get: () =>
        336 +
        (Number.parseFloat(
          viewport.style.getPropertyValue("--wzc-carousel-tail-size"),
        ) || 0),
    },
    scrollWidth: {
      get: () =>
        336 +
        (Number.parseFloat(
          viewport.style.getPropertyValue("--wzc-carousel-tail-size"),
        ) || 0),
    },
  });
  let handle: PagedCarouselHandle | undefined;
  const changes: PagedCarouselViewportChange[] = [];
  host.addEventListener(PAGED_CAROUSEL_VIEWPORT_EVENT, (event) => {
    const change = (event as CustomEvent<PagedCarouselViewportChange>).detail;
    changes.push(change);
    handle = change.handle;
  });
  let enabled = true;
  const onManipulation = vi.fn();
  const controller = new PagedCarouselController(host, {
    viewport: () => viewport,
    itemSelector: ".tile",
    enabled: () => enabled,
    onManipulation,
  });
  controllers.push(controller);
  controller.hostUpdated();
  vi.advanceTimersByTime(20);
  return {
    host,
    viewport,
    controller,
    onManipulation,
    changes,
    get handle() {
      return handle!;
    },
    setAvailable: (value: number) => {
      available = value;
      controller.hostUpdated();
      vi.advanceTimersByTime(20);
    },
    disable: () => {
      enabled = false;
      controller.hostUpdated();
    },
  };
}

function pointer(
  viewport: HTMLElement,
  type: string,
  coordinate: number,
  axis: "vertical" | "horizontal" = "vertical",
) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, {
    button: 0,
    isPrimary: true,
    pointerId: 1,
    clientX: axis === "horizontal" ? coordinate : 0,
    clientY: axis === "vertical" ? coordinate : 0,
  });
  viewport.querySelector(".tile")!.dispatchEvent(event);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: true })),
  );
});
afterEach(() => {
  for (const controller of controllers.splice(0)) controller.hostDisconnected();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("item-aligned carousel pages", () => {
  it.each(["vertical", "horizontal"] as const)(
    "pages and clamps %s offsets, then restores its retained page",
    (axis) => {
      const view = fixture();
      view.handle.setOrientation(axis);
      expect(view.handle.previous).toBe(false);
      expect(view.handle.next).toBe(true);
      view.handle.page(1);
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(96);
      view.viewport.dispatchEvent(
        new KeyboardEvent("keydown", { key: "End", bubbles: true }),
      );
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(288);
      expect(view.handle.next).toBe(false);
      expect(
        view.viewport.style.getPropertyValue("--wzc-carousel-tail-size"),
      ).toBe("52px");
      view.controller.hostDisconnected();
      expect(view.changes.at(-1)).toEqual({ element: view.viewport });
      view.viewport.scrollTop = 0;
      view.viewport.scrollLeft = 0;
      view.controller.hostUpdated();
      vi.advanceTimersByTime(20);
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(288);
      view.disable();
      expect(view.viewport.classList.contains("wzc-paged-carousel")).toBe(
        false,
      );
      expect(
        view.viewport.style.getPropertyValue("--wzc-carousel-tail-size"),
      ).toBe("");
    },
  );

  it.each(["vertical", "horizontal"] as const)(
    "settles keyboard focus onto its containing %s page after native focus scrolling",
    async (axis) => {
      const view = fixture();
      view.handle.setOrientation(axis);
      const tile =
        view.viewport.querySelectorAll<HTMLButtonElement>(".tile")[3]!;
      const activation = vi.fn();
      tile.addEventListener("click", activation);
      tile.focus();
      if (axis === "vertical") view.viewport.scrollTop = 70;
      else view.viewport.scrollLeft = 70;
      await Promise.resolve();
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(96);
      tile.click();
      expect(activation).toHaveBeenCalledOnce();
    },
  );

  it("uses global item positions when a virtualized off-page item receives focus", async () => {
    const view = fixture();
    const tiles = view.viewport.querySelectorAll<HTMLButtonElement>(".tile");
    tiles[0]!.setAttribute("aria-setsize", "42");
    tiles[2]!.setAttribute("aria-posinset", "11");
    view.controller.hostUpdated();
    vi.advanceTimersByTime(20);
    tiles[2]!.focus();
    await Promise.resolve();
    expect(view.viewport.scrollTop).toBe(480);
  });

  it("retains the last page when measuring trailing space temporarily clamps native scrolling", () => {
    const view = fixture();
    view.viewport.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
    const removeProperty = view.viewport.style.removeProperty.bind(
      view.viewport.style,
    );
    vi.spyOn(view.viewport.style, "removeProperty").mockImplementation(
      (name) => {
        const previous = removeProperty(name);
        if (name === "--wzc-carousel-tail-size")
          view.viewport.scrollTop = Math.min(
            view.viewport.scrollTop,
            view.viewport.scrollHeight - view.viewport.clientHeight,
          );
        return previous;
      },
    );
    view.controller.hostUpdated();
    vi.advanceTimersByTime(20);
    expect(view.viewport.scrollTop).toBe(288);
  });

  it("starts the next page at the partly visible item instead of skipping it", () => {
    const view = fixture();
    view.setAvailable(120);
    view.handle.page(1);
    expect(view.viewport.scrollTop).toBe(96);
  });

  it("preserves the selected page while its retained viewport is hidden", () => {
    const view = fixture();
    view.handle.page(1);
    view.setAvailable(0);
    view.viewport.scrollTop = 0;
    view.setAvailable(100);
    expect(view.viewport.scrollTop).toBe(96);
    expect(view.handle.previous).toBe(true);
  });

  it("leaves scrolling and keys inside an open native action disclosure alone", () => {
    const view = fixture();
    const menu = document.createElement("details");
    menu.open = true;
    const content = document.createElement("div");
    menu.append(content);
    view.viewport.append(menu);
    const wheel = new WheelEvent("wheel", {
      deltaY: 100,
      cancelable: true,
      bubbles: true,
    });
    content.dispatchEvent(wheel);
    content.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true }),
    );
    expect(wheel.defaultPrevented).toBe(false);
    expect(view.viewport.scrollTop).toBe(0);
  });

  it("normalizes line wheel events and advances only once per wheel gesture", () => {
    const view = fixture();
    const wheel = () =>
      view.viewport.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 1, deltaMode: 1, cancelable: true }),
      );
    expect(wheel()).toBe(false);
    expect(view.viewport.scrollTop).toBe(96);
    wheel();
    wheel();
    expect(view.viewport.scrollTop).toBe(96);
    vi.advanceTimersByTime(181);
    wheel();
    expect(view.viewport.scrollTop).toBe(192);
  });

  it.each(["vertical", "horizontal"] as const)(
    "settles a %s swipe, suppresses its media click, and cancels back to the prior page",
    (axis) => {
      const view = fixture();
      view.handle.setOrientation(axis);
      const activation = vi.fn();
      view.viewport
        .querySelector(".tile")!
        .addEventListener("click", activation);
      pointer(view.viewport, "pointerdown", 100, axis);
      pointer(view.viewport, "pointermove", 40, axis);
      pointer(view.viewport, "pointerup", 40, axis);
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(96);
      view.viewport.querySelector<HTMLElement>(".tile")!.dispatchEvent(
        new MouseEvent("click", {
          detail: 1,
          bubbles: true,
          cancelable: true,
        }),
      );
      expect(activation).not.toHaveBeenCalled();
      pointer(view.viewport, "pointerdown", 100, axis);
      pointer(view.viewport, "pointermove", 30, axis);
      pointer(view.viewport, "pointercancel", 30, axis);
      expect(
        axis === "vertical"
          ? view.viewport.scrollTop
          : view.viewport.scrollLeft,
      ).toBe(96);
      expect(view.onManipulation).toHaveBeenCalled();
    },
  );
});
