import { expect, test } from "@playwright/test";
import type { PtzComponent } from "../../src/stage/components/ptz";
import { installPtz } from "./ptz-fixture";

for (const presentation of ["overlay", "panel", "drawer"] as const) {
  test(`${presentation} rotates screen commands while retaining press/release safety`, async ({
    page,
  }) => {
    await installPtz(page, [], presentation);
    if (presentation === "drawer")
      await page.locator('button[data-control="wzc-ptz"]').click();
    const ptz = page.locator("wzc-ptz");
    for (const [rotation, native] of [
      [0, "up"],
      [90, "left"],
      [180, "down"],
      [270, "right"],
    ] as const) {
      await ptz.evaluate((element, rotation) => {
        (element as PtzComponent).cameras = [
          { entityId: "camera.front", provider: "home_assistant", rotation },
        ];
      }, rotation);
      const up = ptz.getByRole("button", {
        name: "Move camera up",
        exact: true,
      });
      await up.focus();
      await page.keyboard.down("Space");
      await expect
        .poll(() =>
          page.evaluate(() =>
            (window as unknown as { ptzDirections: string[] }).ptzDirections.at(
              -1,
            ),
          ),
        )
        .toBe(native);
      await page.keyboard.up("Space");
      const box = (await up.boundingBox())!;
      await up.click({ position: { x: box.width / 2, y: box.height * 0.2 } });
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { ptzDirections: string[] }).ptzDirections
                .length,
          ),
        )
        .toBe((rotation / 90 + 1) * 2);
    }
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { ptzCalls: unknown[] }).ptzCalls.filter(
            (call) => call === "stop",
          ).length,
      ),
    ).toBe(8);
  });
}
