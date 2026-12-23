import { expect, test } from "@playwright/test";
import type { RecordedMediaRequest } from "../../src/core/recorded-media";
import { installPreview } from "./preview-fixture";

for (const id of [
  "default-landscape-stage",
  "default-landscape-extended-stage",
]) {
  test(`Reverse swaps the top-level columns of ${id}`, async ({ page }) => {
    await installPreview(page, 1440, false, 1080, {
      stageFlow: { default: [id], phone: ["default-mobile-stage"] },
      reversedStageLayouts: [id],
    });
    const stage = page.locator(`[data-stage-design="wzc:${id}"]`);
    const camera = stage.locator('[data-module-type="camera"]');
    const activity = stage.locator('[data-layout-node$="activity-surface"]');
    const preview = stage.locator('[data-module-type="camera_preview"]');
    await expect(camera).toBeVisible();
    await expect(activity).toBeVisible();
    await expect(preview).toBeVisible();
    const [cameraBox, activityBox, previewBox, stageBox] = await Promise.all(
      [camera, activity, preview, stage].map((locator) =>
        locator.boundingBox(),
      ),
    );
    expect(cameraBox!.width / cameraBox!.height).toBeCloseTo(16 / 9, 2);
    if (id === "default-landscape-stage") {
      expect(activityBox!.x + activityBox!.width).toBeLessThanOrEqual(
        cameraBox!.x,
      );
      expect(previewBox!.width).toBeCloseTo(stageBox!.width, 0);
      expect(previewBox!.y).toBeGreaterThan(cameraBox!.y + cameraBox!.height);
    } else {
      expect(previewBox!.x + previewBox!.width).toBeLessThanOrEqual(
        cameraBox!.x,
      );
      expect(activityBox!.x).toBeCloseTo(cameraBox!.x, 0);
      expect(activityBox!.y).toBeGreaterThan(cameraBox!.y + cameraBox!.height);
    }
  });
}

for (const layout of [
  "default-stage",
  "default-landscape-stage",
  "default-landscape-extended-stage",
]) {
  test(`Fit to viewport renders ${layout} when the card starts below the fold`, async ({
    page,
  }) => {
    await installPreview(page, 1440, false, 760, {
      stageFlow: { default: [layout], phone: ["default-mobile-stage"] },
      beforeConfigure: async (page) => {
        await page.locator("camera-optics-card").evaluate((card) => {
          const precedingCard = document.createElement("div");
          precedingCard.style.blockSize = "110vh";
          card.before(precedingCard);
        });
      },
    });
    const card = page.locator("camera-optics-card");
    const camera = card.locator("wzc-camera");
    const stage = card.locator(`[data-stage-design="wzc:${layout}"]`);
    await expect(stage).toBeAttached();
    await expect
      .poll(async () => (await camera.boundingBox())?.height ?? 0)
      .toBeGreaterThan(100);
    const initialHeight = (await card.boundingBox())!.height;
    expect((await card.boundingBox())!.y).toBeGreaterThan(760);
    await camera.scrollIntoViewIfNeeded();
    await expect(camera).toBeInViewport();
    expect((await card.boundingBox())!.height).toBeCloseTo(initialHeight, 0);
  });
}

test("Landscape camera pull-down keeps the handle at the camera edge", async ({
  page,
}) => {
  await installPreview(page, 1500, false, 800, {
    stageFlow: {
      default: ["default-landscape-stage"],
      phone: ["default-mobile-stage"],
    },
  });
  const camera = page.locator("wzc-camera");
  const preview = page.locator("wzc-camera-preview");
  await expect(
    preview.getByRole("button", { name: "Summary Page" }),
  ).toBeVisible();
  for (const name of ["Camera 3", "Group A/B"]) {
    await page.getByRole("tab", { name, exact: true }).click();
    const handle = camera.locator(
      ".swiper-slide-active .stage-resize-handle:visible",
    );
    await expect(handle).toBeVisible();
    const frame = (await camera.boundingBox())!;
    const grip = (await handle.boundingBox())!;
    const x = grip.x + grip.width / 2;
    await page.mouse.move(x, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, 795, { steps: 8 });
    await expect
      .poll(async () => (await camera.boundingBox())!.height)
      .toBeGreaterThan(frame.height + 40);
    await expect
      .poll(async () => {
        const currentFrame = (await camera.boundingBox())!;
        const currentGrip = (await handle.boundingBox())!;
        return Math.abs(
          currentGrip.y +
            currentGrip.height -
            currentFrame.y -
            currentFrame.height,
        );
      })
      .toBeLessThanOrEqual(1);
    await page.mouse.up();
    await expect(
      preview.getByRole("button", { name: "Summary Page" }),
    ).toBeInViewport();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBe(800);
    await expect(handle).toHaveAttribute(
      "aria-valuenow",
      (await handle.getAttribute("aria-valuemax"))!,
    );
    await handle.press("Home");
    await expect
      .poll(async () => (await camera.boundingBox())!.height)
      .toBeCloseTo(frame.height, 0);
  }
});

for (const view of ["sections", "panel"] as const) {
  test(`Landscape fits the available height in ${view}`, async ({ page }) => {
    const { width, height } =
      view === "panel"
        ? { width: 2280, height: 1240 }
        : { width: 1440, height: 760 };
    await installPreview(page, width, false, height, {
      stageFlow: {
        default: ["default-landscape-stage"],
        phone: ["default-mobile-stage"],
      },
    });
    const card = page.locator("camera-optics-card");
    await card.evaluate((element, viewType) => {
      const dashboard = document.createElement(`hui-${viewType}-view`);
      dashboard.style.cssText = "display:block;padding:56px 16px 16px";
      document.body.style.margin = "0";
      if (viewType === "sections") {
        dashboard.style.display = "grid";
        dashboard.style.gridTemplateColumns = "repeat(4, minmax(0, 1fr))";
        (element as HTMLElement).style.gridColumn = "span 3";
      }
      element.replaceWith(dashboard);
      dashboard.append(element);
    }, view);
    const preview = card.locator("wzc-camera-preview .tiles");
    await expect(preview).toBeVisible();
    if (view === "sections") {
      await expect
        .poll(async () => (await card.boundingBox())!.width)
        .toBeLessThan(1100);
      await expect
        .poll(async () => (await card.boundingBox())!.height)
        .toBe(688);
      await card.evaluate((element) => {
        (element as HTMLElement).style.gridColumn = "span 4";
      });
    }
    await expect
      .poll(async () => (await card.boundingBox())!.width)
      .toBe(width - 32);
    await expect
      .poll(async () => (await card.boundingBox())!.height)
      .toBe(height - 72);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBe(height);
    await preview.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(
      preview.getByRole("button", { name: "Camera 8", exact: true }),
    ).toBeInViewport({ ratio: 0.5 });

    if (view === "panel") {
      await card.evaluate((element) => {
        const { config } = (
          window as unknown as {
            previewFixture: { config: Record<string, unknown> };
          }
        ).previewFixture;
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig({
          ...config,
          card_height_mode: "auto",
        });
      });
      await expect(card).toHaveClass(/height-mode-auto/);
      const navigation = card.locator("wzc-camera-navigation");
      const reviews = card.locator("wzc-reviews wzc-activity-list .viewport");
      await expect(reviews).toBeVisible();
      await expect
        .poll(async () => {
          const bar = (await navigation.boundingBox())!;
          const activity = (await reviews.boundingBox())!;
          return Math.abs(bar.y + bar.height - activity.y - activity.height);
        })
        .toBeLessThanOrEqual(1);

      await page.setViewportSize({ width: 1995, height: 1245 });
      await card.evaluate((element) => {
        const panel = element.parentElement!;
        panel.style.boxSizing = "border-box";
        panel.style.blockSize = "100dvh";
        const { config } = (
          window as unknown as {
            previewFixture: {
              config: Record<string, unknown> & { cameras: unknown[] };
            };
          }
        ).previewFixture;
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig({
          ...config,
          card_height_mode: "fill_container",
          cameras: config.cameras.slice(0, 2),
        });
      });
      await expect(card).toHaveClass(/height-mode-fill-container/);
      await expect(preview.locator("[data-entity-id]")).toHaveCount(2);
      await expect
        .poll(() =>
          preview.evaluate(
            (element) => element.scrollHeight - element.clientHeight,
          ),
        )
        .toBe(0);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBe(1245);

      const camera = card.locator("wzc-camera");
      const originalCameraHeight = (await camera.boundingBox())!.height;
      await page.setViewportSize({ width: 1995, height: 960 });
      await expect
        .poll(async () => (await camera.boundingBox())!.height)
        .toBeLessThan(originalCameraHeight);
      await expect
        .poll(() =>
          preview.evaluate(
            (element) => element.scrollHeight - element.clientHeight,
          ),
        )
        .toBe(0);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
        .toBe(960);

      const activity = card.locator('[data-layout-node$="activity-surface"]');
      const cameraAspectError = async () => {
        const frame = (await camera.boundingBox())!;
        return Math.abs(frame.width - (frame.height * 16) / 9);
      };
      await expect.poll(cameraAspectError).toBeLessThanOrEqual(1);
      const fittedWidth = (await camera.boundingBox())!.width;
      const activityWidth = (await activity.boundingBox())!.width;
      await page.setViewportSize({ width: 2230, height: 960 });
      await expect
        .poll(async () => (await activity.boundingBox())!.width)
        .toBeGreaterThan(activityWidth + 180);
      await expect
        .poll(async () => (await camera.boundingBox())!.width)
        .toBeLessThanOrEqual(fittedWidth + 1);
      await expect.poll(cameraAspectError).toBeLessThanOrEqual(1);
      await expect
        .poll(() =>
          preview.evaluate(
            (element) => element.scrollHeight - element.clientHeight,
          ),
        )
        .toBe(0);

      await card.evaluate((element) => {
        const { config } = (
          window as unknown as {
            previewFixture: {
              config: Record<string, unknown> & { cameras: unknown[] };
            };
          }
        ).previewFixture;
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig({
          ...config,
          card_height_mode: "auto",
          cameras: config.cameras.slice(0, 2),
          preview_page: { show_meta: false },
        });
      });
      await expect(card.locator("wzc-camera-preview")).not.toHaveAttribute(
        "data-preview-meta",
        "",
      );
      await expect
        .poll(async () => {
          const outer = (await card.boundingBox())!;
          const tile = (await preview
            .locator("[data-entity-id]")
            .last()
            .boundingBox())!;
          return outer.y + outer.height - tile.y - tile.height;
        })
        .toBeLessThanOrEqual(24);
    }
  });
}

test("Landscape Full Stage places Activity beside the camera and camera previews below both", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 1080, {
    stageFlow: {
      default: ["default-landscape-stage", "default-preview-stage"],
      phone: ["default-mobile-stage", "default-preview-stage"],
    },
    groups: [
      {
        id: "custom:front",
        name: "Front",
        source: "custom",
        entity_ids: ["camera.preview_3", "camera.preview_4"],
        unmapped_count: 0,
        can_edit: true,
      },
    ],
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
  await preview.getByRole("button", { name: "Fewer columns" }).click();
  await expect(preview.locator("wzc-camera-preview")).toHaveAttribute(
    "data-preview-columns",
    "3",
  );
  await preview.getByRole("button", { name: "More columns" }).click();
  await expect(preview.locator("wzc-camera-preview")).toHaveAttribute(
    "data-preview-columns",
    "4",
  );
  const moreColumns = preview.getByRole("button", { name: "More columns" });
  const fewerColumns = preview.getByRole("button", { name: "Fewer columns" });
  for (let columns = 4; columns < 8; columns++) await moreColumns.click();
  await expect(moreColumns).toBeDisabled();
  await expect
    .poll(() =>
      preview
        .locator(".tiles")
        .evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBe(0);
  for (let columns = 8; columns > 4; columns--) await fewerColumns.click();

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

  await preview
    .getByRole("button", { name: "All cameras", exact: true })
    .click();
  await preview.getByRole("button", { name: "Front", exact: true }).click();
  await expect(preview.locator("[data-entity-id]")).toHaveCount(2);
  await preview
    .getByRole("button", { name: "Summary Page", exact: true })
    .click();
  await page.getByRole("button", { name: "Main Cameras", exact: true }).click();
  await expect(stage).toBeVisible();

  await navigation.getByRole("tab", { name: "All", exact: true }).click();
  const standalonePreview = page.locator(
    '[data-stage-design="wzc:default-preview-stage"] wzc-camera-preview',
  );
  await expect(standalonePreview).toBeVisible();
  await expect(stage).toHaveCount(0);
  await standalonePreview
    .getByRole("button", { name: "Summary Page", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Camera Preview", exact: true })
    .click();
  await expect(standalonePreview).toBeVisible();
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
  await expect(firstPreview).toBeInViewport({ ratio: 0.2 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBe(390);
  const lastPreview = preview.getByRole("button", {
    name: "Camera 8",
    exact: true,
  });
  await lastPreview.scrollIntoViewIfNeeded();
  await expect(lastPreview).toBeInViewport({ ratio: 0.2 });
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
  const previousCameraTile = page.locator(
    'wzc-camera-preview [data-entity-id="camera.preview_1"]',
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

  await expect(tile).toHaveJSProperty("live", true);
  await expect(previousCameraTile).toHaveJSProperty("live", false);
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
  await expect(previousCameraTile).toHaveJSProperty("live", true);
  await expect(
    page.locator(".swiper-slide-active .fallback-host video"),
  ).toBeAttached();
});

test("The card editor fits Landscape to its pane and uses Preview snapshots", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 1080, {
    stageFlow: {
      default: ["default-landscape-stage", "default-preview-stage"],
      phone: ["default-mobile-stage", "default-preview-stage"],
    },
  });
  const card = page.locator("camera-optics-card");
  const landscape = card.locator(
    '[data-stage-design="wzc:default-landscape-stage"]',
  );
  await card.evaluate((element) => {
    (element as HTMLElement).style.inlineSize = "500px";
  });
  await expect(landscape).toHaveAttribute("data-stage-variant", "phone");
  await card.evaluate((element) => {
    const previewCard = element as HTMLElement & {
      preview: boolean;
      setConfig(config: unknown): void;
    };
    const { config } = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    previewCard.preview = true;
    previewCard.setConfig({ ...config, preview_page: { live: "always" } });
  });
  for (const width of [500, 570, 900]) {
    await card.evaluate((element, width) => {
      (element as HTMLElement).style.inlineSize = `${width}px`;
    }, width);
    await expect(landscape).toHaveAttribute("data-stage-variant", "default");
    await expect
      .poll(async () => (await card.locator("ha-card").boundingBox())!.width)
      .toBeCloseTo(width, 0);
  }

  const tile = card.locator(
    'wzc-camera-preview [data-entity-id="camera.preview_3"]',
  );
  await expect(tile).toHaveJSProperty("live", false);
  await expect(tile.locator("img.poster")).toBeVisible();
  await card.getByRole("tab", { name: "All", exact: true }).click();
  await expect(
    card.locator('[data-stage-design="wzc:default-preview-stage"]'),
  ).toBeVisible();
  await expect(tile).toHaveJSProperty("live", false);
  await expect(tile.locator("img.poster")).toBeVisible();
});

test("Landscape recorded media drawer follows the camera column width", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 1080, {
    stageFlow: {
      default: ["default-landscape-stage"],
      phone: ["default-mobile-stage"],
    },
  });
  const camera = page.locator("wzc-camera");
  const activity = page.locator('[data-layout-node$="activity-surface"]');
  await expect(camera).toBeVisible();
  await activity.evaluate((element) => {
    element.dispatchEvent(
      new CustomEvent("wzc-recorded-media-open", {
        bubbles: true,
        composed: true,
        detail: {
          id: "landscape-review",
          kind: "snapshot",
          presentation: "review",
          preferredTransport: "file",
          sources: [],
          posterUrl: "/preview-still.svg",
          playerOverride: "bottom_drawer",
          title: "Landscape review",
        } satisfies RecordedMediaRequest,
      }),
    );
  });
  const drawer = page.locator("wzc-recorded-media-bottom-drawer dialog");
  await expect(drawer).toBeVisible();
  const matchCameraWidth = async () => {
    await expect
      .poll(async () => {
        const frame = (await camera.boundingBox())!;
        const dialog = (await drawer.boundingBox())!;
        return Math.max(
          Math.abs(frame.x - dialog.x),
          Math.abs(frame.width - dialog.width),
        );
      })
      .toBeLessThanOrEqual(1);
    const dialog = (await drawer.boundingBox())!;
    expect(dialog.x + dialog.width).toBeLessThan(
      (await activity.boundingBox())!.x,
    );
  };
  await matchCameraWidth();
  await page.setViewportSize({ width: 1200, height: 1080 });
  await matchCameraWidth();
});

test("A Stage with independent IDs fits its modules and anchors playback to its camera column", async ({
  page,
}) => {
  await installPreview(page, 1440, false, 980, {
    stageFlow: {
      default: ["default-landscape-stage"],
      phone: ["default-mobile-stage"],
    },
    beforeConfigure: (page) =>
      page.evaluate(async () => {
        const runtimePath = "/src/stage/layout-runtime.ts";
        const { LayoutRuntime } = await import(runtimePath);
        const setStageSet = LayoutRuntime.prototype.setStageSet;
        const originalId = "wzc:default-landscape-stage";
        const newId = "test:custom-stage";
        LayoutRuntime.prototype.setStageSet = function (
          designs: readonly { id: string }[],
          flow: { default: readonly string[]; phone: readonly string[] },
          ...args: unknown[]
        ) {
          const updated = designs.map((design) => {
            if (design.id !== originalId) return design;
            const ids = new Map<string, string>([[originalId, newId]]);
            JSON.stringify(design, (_key, value: unknown) => {
              if (
                value &&
                typeof value === "object" &&
                "kind" in value &&
                "id" in value &&
                typeof value.id === "string" &&
                !ids.has(value.id)
              )
                ids.set(value.id, `test:node-${ids.size}`);
              return value;
            });
            const copy = JSON.parse(
              JSON.stringify(design, (_key, value: unknown) =>
                typeof value === "string" ? (ids.get(value) ?? value) : value,
              ),
            ) as {
              variants: {
                default: {
                  root: {
                    columns: number;
                    children: {
                      grid: { column: number; columnSpan: number };
                    }[];
                  };
                };
              };
            };
            const root = copy.variants.default.root;
            for (const { grid } of root.children)
              grid.column = root.columns - grid.column - grid.columnSpan + 2;
            return copy;
          });
          setStageSet.call(
            this,
            updated,
            { ...flow, default: [newId] },
            ...args,
          );
        };
      }),
  });
  const card = page.locator("camera-optics-card");
  const camera = card.locator("wzc-camera");
  const activity = card.locator("[data-stage-activity]");
  await expect(card.locator(".stage-grid")).toHaveAttribute(
    "data-stage-design",
    "test:custom-stage",
  );
  await card.getByRole("tab", { name: "Camera 3", exact: true }).click();
  await page.setViewportSize({ width: 560, height: 850 });
  await expect(card.locator(".stage-grid")).toHaveAttribute(
    "data-stage-variant",
    "phone",
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBe(850);
  await expect
    .poll(async () => {
      const reviews = (await card
        .locator("wzc-reviews wzc-activity-list .viewport")
        .boundingBox())!;
      const region = (await activity.boundingBox())!;
      return reviews.y + reviews.height - region.y - region.height;
    })
    .toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 2230, height: 760 });
  await expect(card.locator(".stage-grid")).toHaveAttribute(
    "data-stage-variant",
    "default",
  );
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
    .toBe(760);
  await expect
    .poll(async () => {
      const frame = (await camera.boundingBox())!;
      return Math.abs(frame.width - (frame.height * 16) / 9);
    })
    .toBeLessThanOrEqual(1);
  const activityBounds = (await activity.boundingBox())!;
  expect((await camera.boundingBox())!.x).toBeGreaterThanOrEqual(
    activityBounds.x + activityBounds.width,
  );
  await expect(
    card
      .locator("wzc-camera-preview")
      .getByRole("button", { name: "Summary Page" }),
  ).toBeInViewport();
  await activity.evaluate((element) => {
    element.dispatchEvent(
      new CustomEvent("wzc-recorded-media-open", {
        bubbles: true,
        composed: true,
        detail: {
          id: "custom-stage-review",
          kind: "snapshot",
          presentation: "review",
          preferredTransport: "file",
          sources: [],
          posterUrl: "/preview-still.svg",
          playerOverride: "bottom_drawer",
          title: "Custom stage review",
        } satisfies RecordedMediaRequest,
      }),
    );
  });
  const drawer = card.locator("wzc-recorded-media-bottom-drawer dialog");
  await expect(drawer).toBeVisible();
  await expect
    .poll(async () => {
      const frame = (await camera.boundingBox())!;
      const dialog = (await drawer.boundingBox())!;
      return Math.max(
        Math.abs(frame.x - dialog.x),
        Math.abs(frame.width - dialog.width),
      );
    })
    .toBeLessThanOrEqual(1);
});
