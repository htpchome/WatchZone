import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DURATION_PICKER_CHANGE_EVENT,
  DURATION_PICKER_TAG,
} from "../src/core/constants";
import "../src/ui/duration-picker";
import type { DurationPicker } from "../src/ui/duration-picker";

afterEach(() => document.body.replaceChildren());

async function fixture(value = 1, min = 1, max = 720 * 60 + 59) {
  const picker = document.createElement(DURATION_PICKER_TAG) as DurationPicker;
  Object.assign(picker, { value, min, max });
  const changed = vi.fn();
  picker.addEventListener(DURATION_PICKER_CHANGE_EVENT, changed);
  document.body.append(picker);
  await picker.updateComplete;
  const input = (unit: string) =>
    picker.shadowRoot!.querySelector<HTMLInputElement>(`#${unit}`)!;
  const key = async (unit: string, key: string) => {
    input(unit).dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
    await picker.updateComplete;
  };
  return { picker, input, changed, key };
}

describe("Reusable duration picker", () => {
  it("steps with localized chevrons, respects bounds and keeps typing as two tab stops", async () => {
    const f = await fixture(1, 1, 61);
    const buttons = [
      ...f.picker.shadowRoot!.querySelectorAll<HTMLButtonElement>(".stepper"),
    ];
    expect(buttons.map((button) => button.title)).toEqual([
      "Increase Hours",
      "Decrease Hours",
      "Increase Minutes",
      "Decrease Minutes",
    ]);
    buttons[0].click();
    await f.picker.updateComplete;
    expect(f.picker.value).toBe(61);
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[2].disabled).toBe(true);
    buttons[1].click();
    await f.picker.updateComplete;
    expect(f.picker.value).toBe(1);
    expect(buttons[3].disabled).toBe(true);
    expect(buttons.every((button) => button.tabIndex === -1)).toBe(true);
  });

  it("publishes whole minutes only for user changes and carries minutes across hours", async () => {
    const f = await fixture(59);
    expect(f.changed).not.toHaveBeenCalled();
    await f.key("minutes", "ArrowUp");
    expect(f.picker.value).toBe(60);
    expect(f.input("hours").value).toBe("01");
    expect(f.input("minutes").value).toBe("00");
    const event = f.changed.mock.calls[0][0] as CustomEvent;
    expect(event.detail).toEqual({ value: 60 });
    expect(event.bubbles && event.composed).toBe(true);
    await f.key("minutes", "ArrowDown");
    expect(f.picker.value).toBe(59);
    f.picker.value = 125;
    await f.picker.updateComplete;
    expect(f.input("hours").value).toBe("02");
    expect(f.input("minutes").value).toBe("05");
    expect(f.changed).toHaveBeenCalledTimes(2);
  });

  it("honors duration bounds, Home/End, page stepping and disabled state", async () => {
    const f = await fixture(1, 1, 125);
    await f.key("minutes", "ArrowDown");
    expect(f.picker.value).toBe(1);
    await f.key("minutes", "PageUp");
    expect(f.picker.value).toBe(11);
    await f.key("hours", "End");
    expect(f.picker.value).toBe(125);
    expect(f.input("minutes").getAttribute("aria-valuemax")).toBe("5");
    await f.key("minutes", "Home");
    expect(f.picker.value).toBe(120);
    await f.key("hours", "Home");
    expect(f.picker.value).toBe(1);
    f.picker.disabled = true;
    await f.picker.updateComplete;
    await f.key("minutes", "ArrowUp");
    expect(f.picker.value).toBe(1);
    expect(f.input("minutes").disabled).toBe(true);
  });

  it("allows direct entry, rejects non-digits, and consumes Enter without submitting", async () => {
    const f = await fixture();
    const input = f.input("hours");
    input.focus();
    input.value = "12";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    await f.picker.updateComplete;
    expect(f.picker.value).toBe(721);
    input.value = "12e3";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    expect(input.value).toBe("12");
    const enter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(enter);
    await f.picker.updateComplete;
    expect(enter.defaultPrevented).toBe(true);
    expect(input.value).toBe("12");
    expect(f.picker.value).toBe(721);
  });
});
