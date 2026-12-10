import type { DurationPicker } from "../../src/ui/duration-picker";
import { expect, test, type Page, type Locator } from "@playwright/test";

async function install(page: Page, dark = false, width = 390) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(
    async (options) => {
      const source = "/src/ui/duration-picker.ts";
      const tokensSource = "/src/styles/theme-tokens.ts";
      await import(/* @vite-ignore */ source);
      const { themeTokens } = await import(/* @vite-ignore */ tokensSource);
      document.querySelector("camera-optics-card")!.remove();
      const host = document.createElement("div");
      host.style.cssText = `width:${options.width}px;--primary-color:rgb(0,150,180);--primary-text-color:${options.dark ? "rgb(240,240,240)" : "rgb(25,25,25)"};--secondary-text-color:${options.dark ? "rgb(175,175,175)" : "rgb(95,95,95)"};--secondary-background-color:${options.dark ? "rgb(45,45,45)" : "rgb(232,232,232)"}`;
      const root = host.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = themeTokens.cssText;
      const picker = document.createElement("wzc-duration-picker");
      Object.assign(picker, { value: 1, min: 1, max: 720 * 60 + 59 });
      const values: number[] = [];
      picker.addEventListener("wzc-duration-picker-change", (event) =>
        values.push((event as CustomEvent).detail.value),
      );
      Object.assign(window, { durationValues: values });
      root.append(style, picker);
      document.body.append(host);
    },
    { dark, width },
  );
  await expect(
    page.getByRole("spinbutton", { name: "Minutes", exact: true }),
  ).toHaveValue("01");
}
const pickerFor = (page: Page) => page.locator("wzc-duration-picker");

test("keyboard entry and stepping cross hours without submitting the owner form", async ({
  page,
}) => {
  await install(page);
  const hours = page.getByRole("spinbutton", { name: "Hours", exact: true });
  const minutes = page.getByRole("spinbutton", {
    name: "Minutes",
    exact: true,
  });
  await hours.fill("2");
  await hours.press("Tab");
  await expect(hours).toHaveValue("02");
  await minutes.fill("59");
  await minutes.press("ArrowUp");
  await expect(hours).toHaveValue("03");
  await expect(minutes).toHaveValue("00");
  await minutes.press("ArrowDown");
  await expect(hours).toHaveValue("02");
  await expect(minutes).toHaveValue("59");
  await minutes.press("Enter");
  await expect(minutes).not.toBeFocused();
  expect(
    await pickerFor(page).evaluate(
      (element) => (element as DurationPicker).value,
    ),
  ).toBe(179);
  await pickerFor(page).evaluate((element) => {
    (element as DurationPicker).value = 1;
  });
  await minutes.press("ArrowDown");
  await expect(minutes).toHaveValue("01");
  await minutes.press("PageUp");
  await expect(minutes).toHaveValue("11");
});

test("nearby values, wheel and mouse dragging all change the same bounded value", async ({
  page,
}) => {
  await install(page);
  const wheel = pickerFor(page).locator('[data-unit="minutes"]');
  const minutes = page.getByRole("spinbutton", {
    name: "Minutes",
    exact: true,
  });
  await wheel.getByRole("button", { name: "02 Minutes", exact: true }).click();
  await expect(minutes).toHaveValue("02");
  const hoverBox = (await wheel.boundingBox())!;
  await page.mouse.move(
    hoverBox.x + hoverBox.width / 2,
    hoverBox.y + hoverBox.height / 2,
  );
  await page.mouse.wheel(0, -44);
  await expect(minutes).toHaveValue("03");
  const box = (await wheel.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 44, {
    steps: 8,
  });
  await page.mouse.up();
  await expect(minutes).toHaveValue("04");
  await expect
    .poll(() =>
      pickerFor(page).evaluate((element) =>
        element
          .getAnimations({ subtree: true })
          .every((animation) => animation.playState === "finished"),
      ),
    )
    .toBe(true);
  await pickerFor(page).evaluate((element) => {
    (element as DurationPicker).disabled = true;
  });
  await expect(minutes).toBeDisabled();
  expect(
    await pickerFor(page).evaluate(
      (element) => (element as DurationPicker).value,
    ),
  ).toBe(4);
});

for (const dark of [false, true]) {
  test(`compact picker follows ${dark ? "dark" : "light"} theme and retains 44px rows`, async ({
    page,
  }) => {
    await install(page, dark, 280);
    const picker = pickerFor(page);
    const box = (await picker.locator(".picker").boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(280);
    expect(box.height).toBeLessThan(170);
    await expect(picker.locator(".selection")).toHaveCSS(
      "background-color",
      dark ? "rgb(45, 45, 45)" : "rgb(232, 232, 232)",
    );
    await expect(picker.locator("input").first()).toHaveCSS(
      "color",
      dark ? "rgb(240, 240, 240)" : "rgb(25, 25, 25)",
    );
    for (const row of await picker.locator("input,button").all())
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await picker.evaluate((element) => {
      element.style.fontSize = "24px";
    });
    expect(
      (await picker.locator(".picker").boundingBox())!.width,
    ).toBeLessThanOrEqual(280);
  });
}

test("chevrons step the wheels without adding height or submitting a form", async ({
  page,
}) => {
  await install(page);
  const picker = pickerFor(page);
  const minutes = page.getByRole("spinbutton", {
    name: "Minutes",
    exact: true,
  });
  await picker
    .getByRole("button", { name: "Increase Minutes", exact: true })
    .click();
  await expect(minutes).toHaveValue("02");
  await picker
    .getByRole("button", { name: "Decrease Minutes", exact: true })
    .click();
  await expect(minutes).toHaveValue("01");
  await expect(
    picker.getByRole("button", { name: "Decrease Minutes", exact: true }),
  ).toBeDisabled();
  await picker
    .getByRole("button", { name: "Increase Hours", exact: true })
    .click();
  await expect(
    page.getByRole("spinbutton", { name: "Hours", exact: true }),
  ).toHaveValue("01");
});

async function touchStroke(
  page: Page,
  browserName: string,
  wheel: Locator,
  points: readonly { x: number; y: number }[],
) {
  if (browserName === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [points[0]],
    });
    for (const point of points.slice(1))
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [point],
      });
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await cdp.detach();
  } else
    await wheel.evaluate((element, points) => {
      element.setPointerCapture = () => undefined;
      const first = points[0];
      const root = element.getRootNode() as ShadowRoot;
      const target = root.elementFromPoint(first.x, first.y) ?? element;
      const base = {
        bubbles: true,
        composed: true,
        pointerId: 9,
        pointerType: "touch",
        button: 0,
      };
      target.dispatchEvent(
        new PointerEvent("pointerdown", {
          ...base,
          clientX: first.x,
          clientY: first.y,
        }),
      );
      for (const point of points.slice(1))
        element.dispatchEvent(
          new PointerEvent("pointermove", {
            ...base,
            clientX: point.x,
            clientY: point.y,
          }),
        );
      const last = points[points.length - 1];
      element.dispatchEvent(
        new PointerEvent("pointerup", {
          ...base,
          clientX: last.x,
          clientY: last.y,
        }),
      );
    }, points);
}

test.describe("touch duration wheels", () => {
  test.use({ hasTouch: true });
  test("scrolling starts over dimmed values, reverses at a bound, and leaves tapping for entry", async ({
    page,
    browserName,
  }) => {
    await install(page);
    await pickerFor(page).evaluate((element) => {
      (
        (element.getRootNode() as ShadowRoot).host as HTMLElement
      ).style.marginBlockStart = "80px";
    });
    const wheel = pickerFor(page).locator('[data-unit="minutes"]');
    const input = page.getByRole("spinbutton", {
      name: "Minutes",
      exact: true,
    });
    const box = (await wheel.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + 22;
    await touchStroke(page, browserName, wheel, [
      { x, y },
      { x, y: y + 44 },
      { x, y: y - 44 },
    ]);
    await expect(input).toHaveValue("02");
    await expect(input).not.toBeFocused();
    await expect
      .poll(() =>
        pickerFor(page).evaluate(
          (element) => element.getAnimations({ subtree: true }).length,
        ),
      )
      .toBe(0);
    const inputBox = (await input.boundingBox())!;
    await page.touchscreen.tap(
      inputBox.x + inputBox.width / 2,
      inputBox.y + inputBox.height / 2,
    );
    await expect(input).toBeFocused();
    await input.fill("5");
    await input.press("Enter");
    await pickerFor(page)
      .getByRole("button", { name: "Increase Minutes", exact: true })
      .tap();
    await expect(input).toHaveValue("06");
  });
  test("touch tap and drag do not scroll the parent or repeat after cancellation", async ({
    page,
    browserName,
  }) => {
    await install(page);
    const wheel = pickerFor(page).locator('[data-unit="minutes"]');
    const minutes = page.getByRole("spinbutton", {
      name: "Minutes",
      exact: true,
    });
    await wheel.getByRole("button", { name: "02 Minutes", exact: true }).tap();
    await expect(minutes).toHaveValue("02");
    const box = (await wheel.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await touchStroke(page, browserName, wheel, [
      { x, y },
      { x, y: y - 44 },
    ]);
    await expect(minutes).toHaveValue("03");
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await wheel.evaluate((element) => {
      element.setPointerCapture = () => undefined;
      const base = {
        bubbles: true,
        composed: true,
        pointerId: 11,
        pointerType: "touch",
        button: 0,
        clientY: 100,
      };
      element.dispatchEvent(new PointerEvent("pointerdown", base));
      element.dispatchEvent(new PointerEvent("pointercancel", base));
      element.dispatchEvent(
        new PointerEvent("pointermove", { ...base, clientY: 12 }),
      );
      element.dispatchEvent(
        new PointerEvent("pointerup", { ...base, clientY: 12 }),
      );
    });
    await expect(minutes).toHaveValue("03");
    await pickerFor(page).evaluate((element) => element.remove());
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
