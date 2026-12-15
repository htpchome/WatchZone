import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

for (const side of ["left", "right"] as const) {
  test(`live controls on the ${side} open overflow inward`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 430, height: 700 });
    await installRecordings(page, {
      cameraOnly: true,
      liveControlsPosition: side === "left" ? side : undefined,
      dark: false,
    });

    const camera = page.locator("wzc-camera");
    await expect(camera).toHaveAttribute("overlay-buttons-position", side);
    await camera.evaluate((element) => {
      // Show Camera's real controls while the recording fixture has no live source.
      (
        element as HTMLElement & { positioningPreview: boolean }
      ).positioningPreview = true;
    });
    const rail = camera
      .locator("wzc-camera-controls .control-group.visible")
      .first();
    const button = rail.getByRole("button", { name: "More camera actions" });
    await expect(button).toBeVisible();
    const railBox = (await rail.boundingBox())!;
    const cameraBox = (await camera.boundingBox())!;
    const center = cameraBox.x + cameraBox.width / 2;
    if (side === "left") {
      expect(railBox.x + railBox.width).toBeLessThan(center);
    } else {
      expect(railBox.x).toBeGreaterThan(center);
    }
    await button.click();
    const overflow = rail.locator(".overflow-actions");
    await expect(overflow).toBeVisible();
    const overflowBox = (await overflow.boundingBox())!;
    if (side === "left") {
      expect(overflowBox.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
    } else {
      expect(overflowBox.x + overflowBox.width).toBeLessThanOrEqual(railBox.x);
    }
  });
}
