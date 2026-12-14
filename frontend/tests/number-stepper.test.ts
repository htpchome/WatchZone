import { afterEach, expect, it } from "vitest";
import { NumberStepper } from "../src/ui/number-stepper";
import { NUMBER_STEPPER_CHANGE_EVENT } from "../src/core/constants";
afterEach(() => document.body.replaceChildren());
it("bounds steps and commits keyboard input without emitting blank or invalid values", async () => {
  const stepper = new NumberStepper();
  stepper.value = 5;
  stepper.min = 1;
  stepper.max = 15;
  const values: number[] = [];
  stepper.addEventListener(NUMBER_STEPPER_CHANGE_EVENT, (event) =>
    values.push((event as CustomEvent).detail.value),
  );
  document.body.append(stepper);
  await stepper.updateComplete;
  const input = stepper.shadowRoot!.querySelector("input")!;
  input.value = "";
  input.dispatchEvent(new Event("input"));
  expect(values).toEqual([]);
  input.value = "12";
  input.dispatchEvent(new Event("input"));
  expect(values).toEqual([12]);
  input.value = "20";
  input.dispatchEvent(new Event("change"));
  expect(values).toEqual([12, 15]);
  await stepper.updateComplete;
  const buttons = stepper.shadowRoot!.querySelectorAll("button");
  expect(buttons[1]!.disabled).toBe(true);
  buttons[0]!.click();
  expect(values.at(-1)).toBe(14);
  input.value = "";
  input.dispatchEvent(new Event("change"));
  expect(input.value).toBe("14");
});
