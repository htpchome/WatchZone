import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMERA_RECORDING_DIALOG_TAG,
  CAMERA_RECORDING_CONFIRM_EVENT,
  CAMERA_RECORDING_CANCEL_EVENT,
} from "../src/core/constants";
import "../src/stage/camera-presentation/recording-dialog";

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event("close"));
    },
  });
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
async function fixture(recording = false) {
  const element = document.createElement(CAMERA_RECORDING_DIALOG_TAG);
  element.currentRecording = recording;
  const confirm = vi.fn(() => {
    element.active = false;
  });
  const cancel = vi.fn(() => {
    element.active = false;
  });
  element.addEventListener(CAMERA_RECORDING_CONFIRM_EVENT, confirm);
  element.addEventListener(CAMERA_RECORDING_CANCEL_EVENT, cancel);
  document.body.append(element);
  element.active = true;
  await element.updateComplete;
  return {
    element,
    confirm,
    cancel,
    dialog: element.shadowRoot!.querySelector("dialog")!,
  };
}
describe("Recording task dialog", () => {
  it.each([
    ["2 Min", 120],
    ["5 Min", 300],
  ])("starts only the selected %s preset", async (label, seconds) => {
    const f = await fixture();
    expect(f.confirm).not.toHaveBeenCalled();
    const badge = f.dialog.querySelector("wzc-badge")!;
    expect(badge.textContent).toBe("on_demand");
    expect(badge.color).toBe("orange");
    const button = [
      ...f.dialog.querySelectorAll<HTMLButtonElement>("footer button"),
    ].find((button) => button.textContent?.trim() === label)!;
    button.click();
    button.click();
    expect(f.confirm).toHaveBeenCalledTimes(1);
    expect(f.confirm.mock.calls[0]).toMatchObject([
      { detail: { recording: true, durationSeconds: seconds } },
    ]);
    expect(f.cancel).not.toHaveBeenCalled();
  });
  it("uses custom duration and resets that mode between openings", async () => {
    const f = await fixture();
    f.dialog.querySelector("wzc-duration-control")!.dispatchEvent(
      new CustomEvent("wzc-duration-control-change", {
        detail: { enabled: true, value: 7 },
      }),
    );
    await f.element.updateComplete;
    const buttons = [...f.dialog.querySelectorAll("footer button")].map(
      (button) => button.textContent?.trim(),
    );
    expect(buttons).toEqual(["Cancel", "Start"]);
    f.dialog
      .querySelector("form")!
      .dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    expect(f.confirm.mock.calls[0]).toMatchObject([
      { detail: { recording: true, durationSeconds: 420 } },
    ]);
    await f.element.updateComplete;
    f.element.active = true;
    await f.element.updateComplete;
    const duration = f.dialog.querySelector("wzc-duration-control")!;
    await duration.updateComplete;
    expect(duration.enabled).toBe(false);
    expect(duration.value).toBe(1);
    expect(
      [...f.dialog.querySelectorAll("footer button")].map((button) =>
        button.textContent?.trim(),
      ),
    ).toEqual(["Cancel", "2 Min", "5 Min"]);
  });
  it("only offers Cancel or Stop for an active recording", async () => {
    const f = await fixture(true);
    expect(f.dialog.querySelector("wzc-duration-control")).toBeNull();
    expect(f.dialog.querySelectorAll("footer button")).toHaveLength(2);
    f.dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    expect(f.confirm.mock.calls[0]).toMatchObject([
      { detail: { recording: false } },
    ]);
  });
  it("Cancel never emits a recording command, and pending submissions are ignored", async () => {
    const f = await fixture();
    f.element.pending = true;
    await f.element.updateComplete;
    f.dialog
      .querySelector("form")!
      .dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
    expect(f.confirm).not.toHaveBeenCalled();
    f.element.pending = false;
    await f.element.updateComplete;
    f.dialog.querySelector<HTMLButtonElement>("footer button")!.click();
    expect(f.cancel).toHaveBeenCalledOnce();
    expect(f.confirm).not.toHaveBeenCalled();
  });
});

it("updates the backend countdown only while the Stop dialog is open", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T21:00:00Z"));
  try {
    const f = await fixture(true);
    f.element.timers = [{ endsAt: "2026-12-10T21:01:05Z" }];
    await f.element.updateComplete;
    expect(f.dialog.querySelector("time")?.textContent).toBe("1m 5s");
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.dialog.querySelector("time")?.textContent).toBe("1m 3s");
    f.element.active = false;
    await f.element.updateComplete;
    expect(vi.getTimerCount()).toBe(0);
    expect(f.confirm).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});
