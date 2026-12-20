import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test("Landscape Full Stage places Activity beside the camera and camera previews below both", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 1080, {
    stageFlow: {
      default: ["default-landscape-stage", "default-preview-stage"],
      phone: ["default-mobile-stage", "default-preview-stage"],
    },
  });
  const stage = page.locator(
    '[data-stage-design="wzc:default-landscape-stage"]',
  );
  const camera = stage.locator('[data-module-type="camera"]');
  const navigation = stage.locator('[data-module-type="camera-navigation"]');
  const activity = stage.locator('[data-layout-node$="activity-surface"]');
  const preview = stage.locator('[data-module-type="camera_preview"]');
  await expect(camera.locator("wzc-camera")).toBeVisible();
  await expect(navigation.locator("wzc-camera-navigation")).toBeVisible();
  await expect(activity.locator('[data-module-type="toolbar"]')).toBeVisible();
  await expect(activity.locator("wzc-reviews")).toBeVisible();
  await expect(preview.locator("[data-entity-id]")).toHaveCount(8);
  await expect
    .poll(() =>
      preview
        .locator(".tiles")
        .evaluate(
          (element) =>
            getComputedStyle(element).gridTemplateColumns.split(" ").length,
        ),
    )
    .toBe(4);

  const cameraBounds = (await camera.boundingBox())!;
  const navigationBounds = (await navigation.boundingBox())!;
  const activityBounds = (await activity.boundingBox())!;
  const previewBounds = (await preview.boundingBox())!;
  expect(cameraBounds.x + cameraBounds.width).toBeLessThanOrEqual(
    activityBounds.x,
  );
  expect(activityBounds.y).toBeCloseTo(cameraBounds.y);
  expect(navigationBounds.x).toBeCloseTo(cameraBounds.x);
  expect(navigationBounds.y).toBeGreaterThanOrEqual(
    cameraBounds.y + cameraBounds.height,
  );
  expect(previewBounds.y).toBeGreaterThanOrEqual(
    Math.max(
      navigationBounds.y + navigationBounds.height,
      activityBounds.y + activityBounds.height,
    ) - 1,
  );
  expect(previewBounds.x).toBeCloseTo(cameraBounds.x);
  expect(previewBounds.x + previewBounds.width).toBeCloseTo(
    activityBounds.x + activityBounds.width,
  );
  expect(activityBounds.y + activityBounds.height).toBeCloseTo(
    navigationBounds.y + navigationBounds.height,
  );

  await preview.getByRole("button", { name: "Camera 3", exact: true }).click();
  await expect(
    navigation.getByRole("tab", { name: "Camera 3", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(camera.locator("wzc-camera")).toBeVisible();
  await expect(preview.locator("wzc-camera-preview")).toBeVisible();

  await navigation.getByRole("tab", { name: "All", exact: true }).click();
  const standalonePreview = page.locator(
    '[data-stage-design="wzc:default-preview-stage"] wzc-camera-preview',
  );
  await expect(standalonePreview).toBeVisible();
  await expect(stage).toHaveCount(0);
  await standalonePreview
    .getByRole("button", { name: "Camera 4", exact: true })
    .click();
  await expect(
    navigation.getByRole("tab", { name: "Camera 4", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(preview.locator("wzc-camera-preview")).toBeVisible();

  await page.setViewportSize({ width: 1000, height: 680 });
  await expect
    .poll(async () => {
      const nav = (await navigation.boundingBox())!;
      const right = (await activity.boundingBox())!;
      return Math.abs(nav.y + nav.height - right.y - right.height);
    })
    .toBeLessThanOrEqual(1);
  await expect
    .poll(() =>
      page
        .locator("camera-optics-card")
        .evaluate((element) => element.getBoundingClientRect().bottom),
    )
    .toBeLessThanOrEqual(681);
  await expect
    .poll(() =>
      preview
        .locator(".tiles")
        .evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeGreaterThan(0);

  await page.setViewportSize({ width: 844, height: 390 });
  const firstPreview = preview.getByRole("button", {
    name: "Camera 1",
    exact: true,
  });
  await firstPreview.scrollIntoViewIfNeeded();
  await expect(firstPreview).toBeInViewport({ ratio: 0.5 });
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  const lastPreview = preview.getByRole("button", {
    name: "Camera 8",
    exact: true,
  });
  await lastPreview.scrollIntoViewIfNeeded();
  await expect(lastPreview).toBeInViewport({ ratio: 0.5 });
  await expect
    .poll(() =>
      preview.locator(".tiles").evaluate((element) => element.scrollTop),
    )
    .toBeGreaterThan(0);

  await page.setViewportSize({ width: 500, height: 900 });
  await expect(stage).toHaveAttribute("data-stage-variant", "phone");
  const stackedNav = (await navigation.boundingBox())!;
  const stackedActivity = (await activity.boundingBox())!;
  const stackedPreview = (await preview.boundingBox())!;
  expect(stackedActivity.x).toBeCloseTo(stackedNav.x);
  expect(stackedActivity.y).toBeGreaterThan(stackedNav.y + stackedNav.height);
  expect(stackedPreview.y).toBeGreaterThan(
    stackedActivity.y + stackedActivity.height,
  );
});

test("Landscape tiles show activity without taking the focused camera's live session", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 1080, {
    stageFlow: {
      default: ["default-landscape-stage"],
      phone: ["default-mobile-stage"],
    },
  });
  await page.locator("camera-optics-card").evaluate((element) => {
    const fixture = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    fixture.config = {
      ...fixture.config,
      alert_detection_highlight: "alerts",
      alert_detection_takeover: "alerts",
      start_alert_takeover_on: true,
      preview_page: { live: "always" },
    };
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
      fixture.config,
    );
  });
  const camera = page.getByRole("tab", { name: /^Camera 3\b/ });
  const tile = page.locator(
    'wzc-camera-preview [data-entity-id="camera.preview_3"]',
  );
  const activitySubscribers = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            previewFixture: {
              activitySubscriberSets: Map<
                string,
                Set<(value: unknown) => void>
              >;
            };
          }
        ).previewFixture.activitySubscriberSets.get("camera.preview_3:reviews")
          ?.size,
    );

  await expect(tile).toHaveJSProperty("live", false);
  await expect.poll(activitySubscribers).toBe(1);
  await expect(camera).toHaveAttribute("aria-selected", "false");
  await page.evaluate(() => {
    const { activity } = (
      window as unknown as {
        previewFixture: { activity: Map<string, (value: unknown) => void> };
      }
    ).previewFixture;
    activity.get("camera.preview_3:reviews")?.({
      cameraName: "preview_3",
      classification: "alert",
      id: "landscape-alert",
      phase: "new",
      topic: "reviews",
    });
  });

  await expect(tile.locator(".tile")).toHaveClass(/\balert\b/);
  await expect(camera).toHaveAttribute("aria-selected", "true");
  await expect(tile).toHaveJSProperty("live", false);
});
