import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RECORDING_HISTORY_TAG } from "../src/core/recording-history";
import { homeAssistantDateKey } from "../src/core/date-time";
import { getMediaSessionManager } from "../src/core/media-session-manager";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type {
  LivePresentationLease,
  RecordingHistoryRequest,
} from "../src/core/recording-history";
import type { RecordingHistory } from "../src/features/media-viewer/recording-history";
import "../src/features/media-viewer/recording-history";

describe("history waits for its lazy live presentation", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(HTMLDialogElement.prototype, "show", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLDialogElement.prototype, "show");
    Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  });

  async function open() {
    const locale = { language: "en", time_zone: "UTC" };
    const release = vi.fn().mockResolvedValue(true);
    const attach = vi
      .fn<NonNullable<RecordingHistoryRequest["livePort"]>["attach"]>()
      .mockReturnValue(undefined);
    const unsubscribe = vi.fn();
    let notify: (() => void) | undefined;
    const subscribe = vi.fn((listener: () => void) => {
      notify = listener;
      return unsubscribe;
    });
    const element = document.createElement(
      RECORDING_HISTORY_TAG,
    ) as RecordingHistory;
    element.api = {
      locale,
      callWS: vi.fn().mockResolvedValue({ items: [] }),
    } as unknown as HomeAssistantApi;
    element.request = {
      anchor: document.body,
      initialView: "timeline",
      livePort: { attach, subscribe },
      binding: {
        snapshot: () => ({
          entityId: "camera.front",
          cameraLabel: "Front",
          selectedDate: homeAssistantDateKey(Date.now() / 1000, locale),
          availableDates: [],
          hours: [],
          loading: false,
        }),
        subscribe: () => () => undefined,
        selectDate: vi.fn(),
      },
    };
    document.body.append(element);
    await element.updateComplete;
    await element.updateComplete;
    return {
      element,
      attach,
      release,
      subscribe,
      unsubscribe,
      notify: () => notify?.(),
    };
  }

  it("acquires a presentation registered later and cancels the pending timeout", async () => {
    const state = await open();
    expect(state.attach).toHaveBeenCalledTimes(1);
    expect(
      state.element.shadowRoot?.querySelector(".media-notice")?.textContent,
    ).toContain("Loading");
    await vi.advanceTimersByTimeAsync(4000);
    state.attach.mockReturnValue(liveLease(state.release));
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(2);
    expect(state.unsubscribe).not.toHaveBeenCalled();
    expect(state.element.shadowRoot?.querySelector(".media-notice")).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state.element.shadowRoot?.querySelector(".media-notice")).toBeNull();
    state.element.remove();
    expect(state.release).toHaveBeenCalledOnce();
    expect(state.unsubscribe).toHaveBeenCalledOnce();
  });

  it("reclaims a lost live presentation while leaving healthy updates attached", async () => {
    const state = await open();
    let active = true;
    state.attach.mockReturnValue(liveLease(state.release, () => active));
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(2);
    state.notify();
    state.notify();
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(2);
    expect(state.release).not.toHaveBeenCalled();

    active = false;
    state.attach.mockReturnValue(undefined);
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.release).toHaveBeenCalledOnce();
    expect(
      state.element.shadowRoot?.querySelector(".media-notice")?.textContent,
    ).toContain("Loading");
    await vi.advanceTimersByTimeAsync(9000);
    const replacementRelease = vi.fn().mockResolvedValue(true);
    state.attach.mockReturnValue(liveLease(replacementRelease));
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(4);
    expect(state.subscribe).toHaveBeenCalledTimes(2);
    expect(state.unsubscribe).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    expect(state.element.shadowRoot?.querySelector(".media-notice")).toBeNull();
    state.element.remove();
    expect(replacementRelease).toHaveBeenCalledOnce();
    expect(state.unsubscribe).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reclaims an inactive lease when Go Live is selected without an availability notification", async () => {
    const state = await open();
    let active = true;
    state.attach.mockReturnValue(liveLease(state.release, () => active));
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    active = false;
    const replacementRelease = vi.fn().mockResolvedValue(true);
    state.attach.mockReturnValue(liveLease(replacementRelease));
    state.element.shadowRoot
      ?.querySelector<HTMLButtonElement>(".timeline-tools button")
      ?.click();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.release).toHaveBeenCalledOnce();
    expect(state.attach).toHaveBeenCalledTimes(3);
    expect(state.element.shadowRoot?.querySelector(".media-notice")).toBeNull();
    state.element.remove();
    expect(replacementRelease).toHaveBeenCalledOnce();
  });

  it("temporarily mutes background live audio for recorded history and releases it on Live", async () => {
    const manager = getMediaSessionManager();
    const acquire = vi.spyOn(manager, "acquireForcedMute");
    const release = vi.spyOn(manager, "releaseForcedMute");
    const state = await open();
    expect(acquire).not.toHaveBeenCalled();
    state.element.request = {
      ...state.element.request!,
      initialTimestamp: Date.now() / 1000 - 10,
    };
    await state.element.updateComplete;
    expect(acquire).toHaveBeenCalledExactlyOnceWith(state.element);
    state.element.shadowRoot
      ?.querySelector<HTMLButtonElement>(".timeline-tools button")
      ?.click();
    await state.element.updateComplete;
    expect(release).toHaveBeenCalledExactlyOnceWith(state.element);
    state.element.remove();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("keeps the card cover until the media owner completes its return", async () => {
    const state = await open();
    let settleAttach!: (ready: boolean) => void;
    let settleSource!: (ready: boolean) => void;
    let settleRelease!: (ready: boolean) => void;
    const attached = new Promise<boolean>((resolve) => {
      settleAttach = resolve;
    });
    const source = new Promise<boolean>((resolve) => {
      settleSource = resolve;
    });
    const released = new Promise<boolean>((resolve) => {
      settleRelease = resolve;
    });
    const release = vi.fn(() => released);
    const transition = vi.fn((to: "source" | "target") =>
      to === "source" ? source : Promise.resolve(true),
    );
    state.attach.mockReturnValue({
      ...liveLease(release),
      ready: attached,
      transition,
    });
    state.notify();
    await state.element.updateComplete;
    expect(transition).not.toHaveBeenCalled();
    settleAttach(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(transition).toHaveBeenCalledWith("target");

    const dialog = state.element.shadowRoot!.querySelector("dialog")!;
    state.element
      .shadowRoot!.querySelector<HTMLButtonElement>("header button")!
      .click();
    await vi.advanceTimersByTimeAsync(0);
    expect(transition).toHaveBeenCalledWith("source");
    expect(release).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
    settleSource(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(release).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(true);
    settleRelease(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(dialog.open).toBe(false);
  });

  it("keeps one deadline across availability notifications and allows an explicit retry", async () => {
    const state = await open();
    await vi.advanceTimersByTimeAsync(6000);
    state.notify();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4000);
    await state.element.updateComplete;
    const notice = state.element.shadowRoot!.querySelector(".media-notice")!;
    expect(notice.textContent).not.toContain("Loading");
    const retry = notice.querySelector<HTMLButtonElement>("button")!;
    expect(retry.textContent).toContain("Retry");
    retry.click();
    await state.element.updateComplete;
    await state.element.updateComplete;
    expect(state.attach).toHaveBeenCalledTimes(3);
    expect(state.unsubscribe).toHaveBeenCalledOnce();
    expect(state.subscribe).toHaveBeenCalledTimes(2);
    expect(
      state.element.shadowRoot?.querySelector(".media-notice")?.textContent,
    ).toContain("Loading");
  });

  it("removes waiting listeners and timers on teardown without a late attachment", async () => {
    const state = await open();
    state.element.remove();
    expect(state.unsubscribe).toHaveBeenCalledOnce();
    state.notify();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(state.attach).toHaveBeenCalledTimes(1);
    expect(state.release).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

function liveLease(
  release: () => Promise<boolean>,
  active: () => boolean = () => true,
): LivePresentationLease {
  return {
    get active() {
      return active();
    },
    ready: Promise.resolve(true),
    transition: vi.fn().mockResolvedValue(true),
    release,
  };
}
