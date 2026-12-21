import { expect, test } from "@playwright/test";

import { installPreview } from "./preview-fixture";

const stageFlow = {
  default: ["default-stage"],
  phone: ["default-mobile-switcher-stage"],
};

test("mobile switcher stays above the same live Camera across Companion rotation", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", {
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari",
    });
    Object.defineProperty(navigator, "userAgentData", {
      value: { mobile: true, platform: "iOS" },
    });
    Object.defineProperty(navigator, "maxTouchPoints", { value: 5 });
  });
  await installPreview(page, 390, false, 844, { stageFlow });
  const card = page.locator("camera-optics-card");
  const grid = card.locator(".stage-grid");
  const camera = card.locator("wzc-camera");
  const bar = card.locator("wzc-camera-switcher-bar");
  const picker = bar.getByRole("button", { name: "Select camera" });
  await expect(grid).toHaveAttribute(
    "data-stage-design",
    "wzc:default-mobile-switcher-stage",
  );
  await expect(grid).toHaveAttribute("data-stage-variant", "phone");
  await expect(card.locator("wzc-camera-navigation")).toHaveCount(0);
  await picker.click();
  await bar.getByRole("option", { name: "Camera 3", exact: true }).click();
  await expect(picker).toContainText("Camera 3");
  const source = bar.locator("wzc-camera-source");
  await expect(source).toContainText("HLS");
  await expect(source).toContainText(/stream/i);
  const streamPicker = source.getByRole("button", { name: /^Live source:/ });
  await streamPicker.click();
  await expect(source.getByText("Main stream", { exact: true })).toBeVisible();
  await streamPicker.click();
  const video = camera.locator("video").first();
  await expect(video).toBeVisible();
  await video.evaluate((element) =>
    element.setAttribute("data-retained-video", ""),
  );
  const checkGeometry = async () => {
    await expect
      .poll(async () => {
        const [barBox, cameraBox, pickerBox] = await Promise.all([
          bar.boundingBox(),
          camera.boundingBox(),
          picker.boundingBox(),
        ]);
        if (!barBox || !cameraBox || !pickerBox) return false;
        return (
          barBox.y + barBox.height <= cameraBox.y + 1 &&
          Math.abs(barBox.width - cameraBox.width) <= 1 &&
          Math.abs(cameraBox.width / cameraBox.height - 16 / 9) <= 0.03 &&
          Math.abs(
            barBox.x + barBox.width / 2 - pickerBox.x - pickerBox.width / 2,
          ) <= 1
        );
      })
      .toBe(true);
  };
  await checkGeometry();
  for (const layout of [
    { width: 844, height: 390, variant: "default" },
    { width: 390, height: 844, variant: "phone" },
  ]) {
    await page.setViewportSize({ width: layout.width, height: layout.height });
    await expect(grid).toHaveAttribute("data-stage-variant", layout.variant);
    await checkGeometry();
    await expect(camera.locator("video[data-retained-video]")).toBeVisible();
    await expect(picker).toContainText("Camera 3");
  }
  await picker.click();
  await bar.getByRole("option", { name: "All", exact: true }).click();
  await expect(grid).toHaveAttribute(
    "data-stage-design",
    "wzc:default-preview-stage",
  );
});

for (const variant of ["default", "phone"] as const) {
  test(`Stage renders its only ${variant} variant across container widths`, async ({
    page,
  }) => {
    await installPreview(page, 970, false, 900, {
      stageFlow: { ...stageFlow, phone: ["default-mobile-stage"] },
      beforeConfigure: (page) =>
        page.evaluate(async (variant) => {
          const runtimePath = "/src/stage/layout-runtime.ts";
          const { LayoutRuntime } = await import(runtimePath);
          const setStageSet = LayoutRuntime.prototype.setStageSet;
          LayoutRuntime.prototype.setStageSet = function (
            designs: readonly {
              id: string;
              variants: Record<string, unknown>;
            }[],
            ...args: unknown[]
          ) {
            const stage = designs.find(({ id }) => id === "wzc:default-stage")!;
            setStageSet.call(
              this,
              designs.map((design) =>
                design === stage
                  ? {
                      ...stage,
                      variants: { [variant]: stage.variants[variant] },
                    }
                  : design,
              ),
              ...args,
            );
          };
        }, variant),
    });
    const card = page.locator("camera-optics-card");
    const grid = card.locator(".stage-grid");
    const camera = card.locator("wzc-camera");
    await expect(grid).toHaveAttribute("data-stage-variant", variant);
    await expect(camera).toBeVisible();
    await camera.evaluate((element) =>
      element.setAttribute("data-retained-camera", ""),
    );
    await page.setViewportSize({ width: 540, height: 900 });
    await expect(grid).toHaveAttribute("data-stage-presentation", "compact");
    await expect(grid).toHaveAttribute("data-stage-variant", variant);
    await expect(camera).toHaveAttribute("data-retained-camera");
    await expect(camera).toBeVisible();
    await expect(card.locator("wzc-reviews")).toBeVisible();
  });
}
