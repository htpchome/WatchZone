import { expect, test } from "@playwright/test";

import { installPtz as install } from "./ptz-fixture";

test.use({ hasTouch: true });

test("overlay scales above 768px while retaining its bottom and trailing anchor", async ({
  page,
}) => {
  await install(page, []);
  for (const width of [1100, 768, 769, 600]) {
    await page
      .locator("#fixture")
      .evaluate((el, width) => (el.style.width = `${width}px`), width);
    const host = (await page.locator("#fixture").boundingBox())!;
    const pad = page.locator(".ptz-control");
    await expect(pad).toHaveCSS("width", width > 768 ? "132px" : "88px");
    const box = (await pad.boundingBox())!;
    expect(host.x + host.width - box.x - box.width).toBeCloseTo(24, 1);
    expect(host.y + host.height - box.y - box.height).toBeCloseTo(10, 1);
  }
  await expect(page.locator(".preset-toggle")).toHaveCount(0);
});

for (const touch of [false, true]) {
  test(`overlay preset menu selects, dismisses and blocks video gestures, touch=${touch}`, async ({
    page,
  }) => {
    await install(page, [
      "Entrance",
      "Desk",
      "Hall",
      "Four",
      "Five",
      "Six",
      "Seven",
    ]);
    const trigger = page.getByRole("button", { name: "Camera presets" });
    const activate = async () => {
      if (touch) {
        const box = (await trigger.boundingBox())!;
        await page.touchscreen.tap(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
      } else await trigger.click();
    };
    await expect(trigger).toHaveCSS("background-color", "rgb(17, 17, 17)");
    await activate();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveCount(7);
    await expect(menu).toHaveJSProperty("popover", "manual");
    await expect
      .poll(() => menu.evaluate((el) => el.matches(":popover-open")))
      .toBe(true);
    if (touch) {
      const box = (await menu
        .getByRole("menuitem", { name: "Seven" })
        .boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
    }
    await expect(menu).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as { ptzCalls: { preset: string }[] }
          ).ptzCalls.map((call) => call.preset),
        ),
      )
      .toEqual(["Seven"]);
    await activate();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await activate();
    await page.mouse.click(10, 10);
    await expect(menu).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { ptzBackgroundEvents: string[] })
              .ptzBackgroundEvents,
        ),
      )
      .toEqual([]);
  });
}

test("one preset recalls directly and retains a solid home button", async ({
  page,
}) => {
  await install(page, ["Entrance"]);
  const trigger = page.getByRole("button", { name: "Move camera to Entrance" });
  await expect(trigger.locator("ha-icon")).toHaveJSProperty("icon", "mdi:home");
  await trigger.click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { ptzCalls: unknown[] }).ptzCalls.length,
      ),
    )
    .toBe(1);
});
