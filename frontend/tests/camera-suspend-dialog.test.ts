import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sheet = vi.hoisted(() => ({
  isPhone: false,
  dismissals: [] as Array<() => void>,
}));

vi.mock("../src/core/client-profile", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/core/client-profile")>();
  return {
    ...original,
    CLIENT_PROFILE: {
      ...original.CLIENT_PROFILE,
      get isPhone() {
        return sheet.isPhone;
      },
    },
  };
});

vi.mock("../src/ui/bottom-sheet", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../src/ui/bottom-sheet")>();
  return {
    ...original,
    BottomSheetController: class {
      private readonly _dismiss: () => void;
      public constructor(...args: [unknown, unknown, () => void]) {
        this._dismiss = args[2];
        sheet.dismissals.push(this._dismiss);
      }
      public open(): void {}
      public deactivate(): void {}
      public disconnect(): void {}
      public requestClose(): void {
        this._dismiss();
      }
    },
  };
});

import { CAMERA_SUSPEND_DIALOG_TAG } from "../src/core/constants";
import type { CameraSuspendDialog } from "../src/stage/camera-presentation/suspend-dialog";
import "../src/stage/camera-presentation/suspend-dialog";

beforeEach(() => {
  sheet.isPhone = false;
  sheet.dismissals.length = 0;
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

async function fixture(phone = false) {
  sheet.isPhone = phone;
  const parent = document.createElement("section");
  const element = document.createElement(
    CAMERA_SUSPEND_DIALOG_TAG,
  ) as CameraSuspendDialog;
  const cancel = vi.fn(() => {
    element.active = false;
  });
  const confirm = vi.fn((event: Event) => {
    element.active = false;
    return event;
  });
  element.addEventListener("camera-suspend-cancel", cancel);
  element.addEventListener("camera-suspend-confirm", confirm);
  parent.append(element);
  document.body.append(parent);
  element.active = true;
  await element.updateComplete;
  const dialog = element.shadowRoot!.querySelector("dialog")!;
  return { element, dialog, parent, cancel, confirm };
}

describe("Suspend confirmation lifecycle", () => {
  it("resets automatic resume and duration on each opening", async () => {
    const f = await fixture();
    f.dialog.querySelector("wzc-duration-control")!.dispatchEvent(
      new CustomEvent("wzc-duration-control-change", {
        detail: { enabled: true, value: 5 },
      }),
    );
    await f.element.updateComplete;
    f.element.active = false;
    await f.element.updateComplete;
    f.element.active = true;
    await f.element.updateComplete;
    const control = f.dialog.querySelector("wzc-duration-control")!;
    await control.updateComplete;
    expect(control.enabled).toBe(false);
    expect(control.value).toBe(1);
    expect(control.shadowRoot!.querySelector("wzc-duration-picker")).toBeNull();
  });

  it.each([
    [1, 60],
    [2, 120],
  ])(
    "defaults to one minute and submits %s minute(s) as %s seconds",
    async (minutes, seconds) => {
      const f = await fixture();
      const duration = f.dialog.querySelector("wzc-duration-control")!;
      await duration.updateComplete;
      const toggle = duration.shadowRoot!.querySelector<HTMLInputElement>(
        'input[role="switch"]',
      )!;
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change"));
      await f.element.updateComplete;
      await duration.updateComplete;
      const picker = duration.shadowRoot!.querySelector("wzc-duration-picker")!;
      await picker.updateComplete;
      expect(picker.value).toBe(1);
      expect(picker.min).toBe(1);
      if (minutes !== 1)
        duration.dispatchEvent(
          new CustomEvent("wzc-duration-control-change", {
            detail: { enabled: true, value: minutes },
          }),
        );
      f.dialog
        .querySelector<HTMLButtonElement>('button[type="submit"]')!
        .click();
      expect(f.confirm.mock.calls[0]?.[0]).toMatchObject({
        detail: { suspended: true, resumeAfterSeconds: seconds },
      });
    },
  );

  it.each([false, true])(
    "uses a leading close button without confirming, phone=%s",
    async (phone) => {
      const f = await fixture(phone);
      const close = f.dialog.querySelector<HTMLButtonElement>(
        'button[aria-label="Close"]',
      )!;
      expect(f.dialog.querySelector("header")!.firstElementChild).toBe(close);
      close.click();
      await f.element.updateComplete;
      expect(f.cancel).toHaveBeenCalledOnce();
      expect(f.confirm).not.toHaveBeenCalled();
      expect(f.dialog.open).toBe(false);
    },
  );

  it("commits a handle dismissal as cancellation and stays closed on updates", async () => {
    const f = await fixture(true);
    f.element.currentSuspended = true;
    await f.element.updateComplete;
    sheet.dismissals[0]!();
    await f.element.updateComplete;
    expect(f.cancel).toHaveBeenCalledOnce();
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.element.active).toBe(false);
    expect(f.dialog.open).toBe(false);
    f.element.currentSuspended = true;
    f.element.requestUpdate();
    await f.element.updateComplete;
    expect(f.dialog.open).toBe(false);
    expect(f.cancel).toHaveBeenCalledOnce();
  });

  it("keeps the queued confirmation separate from gesture cancellation", async () => {
    const f = await fixture(true);
    f.dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await f.element.updateComplete;
    expect(f.confirm).toHaveBeenCalledOnce();
    expect(f.confirm.mock.calls[0]?.[0]).toMatchObject({
      detail: { suspended: true },
    });
    expect(f.cancel).not.toHaveBeenCalled();
    expect(f.dialog.open).toBe(false);
  });

  it("ignores a queued native close event when the surface was already restored", async () => {
    const f = await fixture();
    expect(f.dialog.open).toBe(true);
    f.dialog.dispatchEvent(new Event("close"));
    await f.element.updateComplete;
    expect(f.cancel).not.toHaveBeenCalled();
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.dialog.open).toBe(true);
  });

  it("dismisses an outside click without a confirmation", async () => {
    const f = await fixture();
    f.dialog.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        right: 500,
        bottom: 400,
        width: 400,
        height: 300,
      }) as DOMRect;
    f.dialog.dispatchEvent(
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: 10,
        clientY: 10,
      }),
    );
    f.dialog.dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: 10, clientY: 10 }),
    );
    await f.element.updateComplete;
    expect(f.cancel).toHaveBeenCalledOnce();
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.dialog.open).toBe(false);
  });

  it("keeps pending confirmation open for close, backdrop and Escape attempts", async () => {
    const f = await fixture();
    f.element.pending = true;
    await f.element.updateComplete;
    f.dialog
      .querySelector<HTMLButtonElement>('button[aria-label="Close"]')!
      .click();
    f.dialog.dispatchEvent(
      new MouseEvent("pointerdown", {
        bubbles: true,
        clientX: -10,
        clientY: -10,
      }),
    );
    f.dialog.dispatchEvent(
      new MouseEvent("click", { bubbles: true, clientX: -10, clientY: -10 }),
    );
    const escape = new Event("cancel", { cancelable: true });
    f.dialog.dispatchEvent(escape);
    await f.element.updateComplete;
    expect(escape.defaultPrevented).toBe(true);
    expect(f.cancel).not.toHaveBeenCalled();
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.dialog.open).toBe(true);
  });

  it("keeps modal pointer, touch and wheel input out of camera ancestors", async () => {
    const f = await fixture();
    const ancestorInput = vi.fn();
    const types = [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "touchstart",
      "touchmove",
      "touchend",
      "touchcancel",
      "wheel",
    ];
    for (const type of types) f.parent.addEventListener(type, ancestorInput);
    const control = f.dialog.querySelector("form")!;
    for (const type of types) {
      const input = new Event(type, {
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      control.dispatchEvent(input);
      expect(input.defaultPrevented).toBe(false);
    }
    expect(ancestorInput).not.toHaveBeenCalled();
  });
});
