import { afterEach, expect, it, vi } from "vitest";
import { PtzDrawerController } from "../src/stage/components/ptz/drawer.controller";

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("retires positioning from the original shadow root after its host disconnects", () => {
  const frame = vi.fn(() => 1);
  vi.stubGlobal("requestAnimationFrame", frame);
  vi.stubGlobal("ResizeObserver", undefined);
  const outer = document.createElement("div"),
    root = outer.attachShadow({ mode: "open" });
  const host = Object.assign(document.createElement("div"), {
    addController: vi.fn(),
    removeController: vi.fn(),
    updateComplete: Promise.resolve(true),
    requestUpdate: vi.fn(),
  });
  const hostRoot = host.attachShadow({ mode: "open" });
  hostRoot.innerHTML =
    '<div class="ptz-drawer"><div class="drawer-surface"><button class="drawer-close">Close</button></div></div>';
  const drawer = hostRoot.querySelector<HTMLElement>(".ptz-drawer")!;
  let opened = false;
  Object.assign(drawer, {
    showPopover: () => {
      opened = true;
    },
    hidePopover: () => {
      opened = false;
    },
    matches: () => opened,
  });
  root.append(host);
  document.body.append(outer);
  const controller = new PtzDrawerController(
    host,
    () => true,
    () => new DOMRect(20, 20, 700, 500),
    () => "right",
    vi.fn(),
  );
  controller.hostUpdated();
  expect(opened).toBe(true);
  host.remove();
  controller.hostDisconnected();
  expect(opened).toBe(false);
  frame.mockClear();
  root.dispatchEvent(new Event("scroll"));
  window.dispatchEvent(new Event("resize"));
  expect(frame).not.toHaveBeenCalled();
});
