import { expect, test, type Locator } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import type { CameraSelectionContext } from "../../src/stage/camera-selection-context";

async function showFullWidth(preview: Locator): Promise<void> {
  const toggle = preview.getByRole("button", {
    name: "List view",
    exact: true,
  });
  if (await toggle.count()) await toggle.click();
  else {
    const fewer = preview.getByRole("button", {
      name: "Fewer columns",
      exact: true,
    });
    while (await fewer.isEnabled()) await fewer.click();
  }
  await expect(preview.locator(".tiles")).not.toHaveClass(/grid/);
}

for (const scenario of [
  { width: 390, height: 900, phone: true },
  { width: 844, height: 390, phone: true },
  { width: 1100, height: 900, phone: false },
]) {
  test(`Preview separates physical cameras and contains both layouts at ${scenario.width}px`, async ({
    page,
  }) => {
    await installPreview(page, scenario.width, scenario.phone, scenario.height);
    const preview = page.locator("wzc-camera-preview");
    await expect(page.locator("wzc-camera")).toHaveCount(0);
    await expect(
      page.locator(
        "wzc-reviews,wzc-recording-hourly,wzc-recording-timeline,wzc-recording-details,wzc-recording-events,wzc-exports",
      ),
    ).toHaveCount(0);
    await expect(preview.locator("[data-entity-id]")).toHaveCount(8);
    const tiles = preview.locator("[data-entity-id]");
    await expect(tiles.first()).toHaveAttribute(
      "data-entity-id",
      "camera.preview_1",
    );
    await expect(tiles.nth(1)).toHaveAttribute(
      "data-entity-id",
      "camera.preview_2",
    );
    await expect(tiles.first()).toBeVisible();
    const mediaBounds = await tiles.first().evaluate((element) => {
      const root = element.shadowRoot!;
      const picture = root.querySelector(".picture")!.getBoundingClientRect();
      const presentation = root.querySelector("wzc-camera-live")!.shadowRoot!;
      const media = presentation
        .querySelector(".media-surface")!
        .getBoundingClientRect();
      return {
        picture: {
          x: picture.x,
          y: picture.y,
          width: picture.width,
          height: picture.height,
        },
        media: {
          x: media.x,
          y: media.y,
          width: media.width,
          height: media.height,
        },
      };
    });
    for (const key of ["x", "y", "width", "height"] as const)
      expect(
        Math.abs(mediaBounds.picture[key] - mediaBounds.media[key]),
        `media fits tile ${key}`,
      ).toBeLessThanOrEqual(1);
    await expect
      .poll(
        () =>
          page
            .locator("camera-optics-card")
            .evaluate((element) => element.getBoundingClientRect().bottom),
        { message: "Preview fits available viewport" },
      )
      .toBeLessThanOrEqual(scenario.height + 1);
    await page.screenshot({ path: `/tmp/co-preview-${scenario.width}.png` });
    const grid = preview.locator(".tiles");
    const columns = () =>
      grid.evaluate(
        (element) =>
          getComputedStyle(element).gridTemplateColumns.split(" ").length,
      );
    const availableWidth = (await preview.boundingBox())!.width;
    const defaultColumns =
      scenario.phone || availableWidth <= 480
        ? 2
        : availableWidth < 1024
          ? 3
          : 4;
    await expect.poll(columns).toBe(defaultColumns);
    const maxRight = await tiles.evaluateAll((elements) =>
      Math.max(
        ...elements.map((element) => element.getBoundingClientRect().right),
      ),
    );
    expect(maxRight).toBeLessThanOrEqual(scenario.width + 1);
    await showFullWidth(preview);
    await expect.poll(columns).toBe(1);
    if (
      await preview
        .getByRole("button", { name: "Grid view", exact: true })
        .count()
    )
      await preview
        .getByRole("button", { name: "Grid view", exact: true })
        .click();
    else
      for (let count = 1; count < defaultColumns; count++)
        await preview
          .getByRole("button", { name: "More columns", exact: true })
          .click();
    await expect.poll(columns).toBe(defaultColumns);
    await tiles.last().scrollIntoViewIfNeeded();
    await expect(tiles.last()).toBeInViewport();
    await tiles
      .nth(1)
      .getByRole("button", { name: "Camera 2", exact: true })
      .click();
    await expect(preview).toHaveCount(0);
    await expect(page.locator("wzc-camera")).toBeVisible();
    await expect(page.locator("wzc-camera .swiper-slide-active")).toHaveCount(
      1,
    );
    await expect
      .poll(() =>
        page.locator("wzc-camera").evaluate((element) => {
          const camera = element as HTMLElement & {
            cameraSelection: CameraSelectionContext;
            selectionId: string;
          };
          let entityId: string | undefined;
          const unsubscribe = camera.cameraSelection.subscribe(
            camera.selectionId,
            (state) => {
              entityId = state.activeEntityId;
            },
          );
          unsubscribe();
          return entityId;
        }),
      )
      .toBe("camera.preview_2");
  });
}

test("Preview promotes only alerting visible tiles and preserves live sessions on selection", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  const target = preview.locator('[data-entity-id="camera.preview_3"]');
  const createdFor = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            previewFixture: { created: string[] };
          }
        ).previewFixture.created.filter(
          (entityId) => entityId === "camera.preview_3",
        ).length,
    );
  await expect(target).toBeInViewport();
  expect(await createdFor()).toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            previewFixture: { activity: Map<string, unknown> };
          }
        ).previewFixture.activity.has("camera.preview_3:reviews"),
      ),
    )
    .toBe(true);
  const notify = (
    classification: "alert" | "detection",
    phase: "new" | "end" = "new",
  ) =>
    page.evaluate(
      ({ classification, phase }) => {
        (
          window as unknown as {
            previewFixture: {
              activity: Map<string, (notification: unknown) => void>;
            };
          }
        ).previewFixture.activity.get("camera.preview_3:reviews")?.({
          cameraName: "preview_3",
          classification,
          id: "active-review",
          phase,
          topic: "reviews",
        });
      },
      { classification, phase },
    );
  await notify("detection");
  await expect(target.locator(".tile")).toHaveClass(/detection/);
  expect(await createdFor()).toBe(0);
  await notify("alert");
  await expect(target.locator(".tile")).toHaveClass(/alert/);
  await expect.poll(createdFor).toBeGreaterThan(0);
  await expect(target.locator("video")).not.toHaveCount(0);
  for (const video of await target.locator("video").all()) {
    expect(
      await video.evaluate((element) => (element as HTMLVideoElement).muted),
    ).toBe(true);
    expect(await video.getAttribute("controls")).toBeNull();
  }
  const before = await createdFor();
  await target.hover();
  await target.getByRole("button", { name: /Live source: HLS/ }).click();
  const streamPicker = target.getByRole("group", { name: "Live stream" });
  await expect(streamPicker.getByRole("button")).toHaveText(["Main stream"]);
  await streamPicker.getByRole("button", { name: "Main stream" }).click();
  await expect(preview).toBeVisible();
  expect(await createdFor()).toBe(before);
  await target.getByRole("button", { name: "Camera 3", exact: true }).click();
  await expect(preview).toHaveCount(0);
  await expect(page.locator("wzc-camera")).toBeVisible();
  await expect(
    page
      .locator("wzc-camera-navigation")
      .locator('button[data-value="camera.preview_3"]'),
  ).toHaveAttribute("aria-selected", "true");
  expect(await createdFor()).toBe(before);
});

test("Preview metadata light actions do not navigate away", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  const target = preview.locator('[data-entity-id="camera.preview_1"]');
  await expect(target.locator(".metadata")).toContainText("Camera 1");
  await target.locator(".lights .light-trigger").click();
  await expect(preview).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { previewFixture: { serviceCalls: unknown[] } })
          .previewFixture.serviceCalls,
    ),
  ).toEqual([]);
});

test("Preview hides metadata and refreshes snapshots only while visible", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/preview-still.svg"))
      requests.push(request.url());
  });
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  await page.locator("camera-optics-card").evaluate((element) => {
    const fixture = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    fixture.config = {
      ...fixture.config,
      preview_page: { show_meta: false, snapshot_interval: 5 },
    };
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
      fixture.config,
    );
  });
  await expect(preview.locator(".metadata")).toHaveCount(0);
  const first = () =>
    requests.filter((url) => url.includes("camera.preview_1")).length;
  await expect.poll(first).toBeGreaterThan(0);
  const before = first();
  await expect.poll(first, { timeout: 8000 }).toBeGreaterThan(before);
  await showFullWidth(preview);
  await preview.locator("[data-entity-id]").last().scrollIntoViewIfNeeded();
  await expect(
    preview.locator('[data-entity-id="camera.preview_1"]'),
  ).not.toBeInViewport();
  await expect
    .poll(
      () =>
        preview
          .locator('[data-entity-id="camera.preview_1"]')
          .evaluate(
            (element) =>
              (element as HTMLElement & { visible: boolean }).visible,
          ),
      { message: "offscreen tile releases visibility" },
    )
    .toBe(false);
  const offscreen = first();
  await page.waitForTimeout(5500);
  expect(first()).toBe(offscreen);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hidden = requests.length;
  await page.waitForTimeout(5500);
  expect(requests.length).toBe(hidden);
});

test("Preview live policies handle overlapping activity independently from highlight settings", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  const target = preview.locator('[data-entity-id="camera.preview_3"]');
  const presentation = target.locator("wzc-camera-live");
  const settings = async (live: string, highlight = "both") =>
    page.locator("camera-optics-card").evaluate(
      (element, { live, highlight }) => {
        const fixture = (
          window as unknown as {
            previewFixture: { config: Record<string, unknown> };
          }
        ).previewFixture;
        fixture.config = {
          ...fixture.config,
          alert_detection_highlight: highlight,
          preview_page: { live },
        };
        (
          element as HTMLElement & { setConfig(config: unknown): void }
        ).setConfig(fixture.config);
      },
      { live, highlight },
    );
  const notify = async (classification: "alert" | "detection", phase = "new") =>
    page.evaluate(
      ({ classification, phase }) => {
        (
          window as unknown as {
            previewFixture: {
              activity: Map<string, (notification: unknown) => void>;
            };
          }
        ).previewFixture.activity.get("camera.preview_3:reviews")?.({
          cameraName: "preview_3",
          classification,
          id: classification,
          phase,
          topic: "reviews",
        });
      },
      { classification, phase },
    );
  const active = () =>
    presentation.evaluate(
      (element) => (element as HTMLElement & { active: boolean }).active,
    );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            previewFixture: { activity: Map<string, unknown> };
          }
        ).previewFixture.activity.has("camera.preview_3:reviews"),
      ),
    )
    .toBe(true);
  await settings("detection");
  await notify("detection");
  await expect
    .poll(active, { message: "detection-only preview plays detection" })
    .toBe(true);
  await notify("alert");
  await expect(target.locator(".tile")).toHaveClass(/alert/);
  await expect
    .poll(active, {
      message: "detection preview stays live during overlapping alert",
    })
    .toBe(true);
  await notify("detection", "end");
  await expect
    .poll(active, { message: "detection-only stops when detection ends" })
    .toBe(false);
  await settings("both", "off");
  await expect
    .poll(active, { message: "both plays ongoing alert with highlights off" })
    .toBe(true);
  await expect(target.locator(".tile")).not.toHaveClass(/alert|detection/);
  await notify("alert", "end");
  await expect
    .poll(active, { message: "both stops after all activity ends" })
    .toBe(false);
  await settings("always");
  await expect
    .poll(active, { message: "always plays without activity" })
    .toBe(true);
});

test("Home Assistant sensor activity opens a camera and returns to Preview", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  await preview
    .getByRole("button", { name: "Turn alert takeover on", exact: true })
    .click();
  const publish = (phase: "new" | "end") =>
    page.evaluate((phase) => {
      const { activity } = (
        window as unknown as {
          previewFixture: {
            activity: Map<string, (notification: unknown) => void>;
          };
        }
      ).previewFixture;
      activity.get("camera.preview_3:reviews")?.({
        cameraName: "preview_3",
        classification: "alert",
        id: "binary_sensor.person:activation",
        phase,
        sensor: true,
        topic: "reviews",
      });
    }, phase);
  await publish("new");
  await expect(page.locator("wzc-camera .camera-carousel")).toHaveClass(
    /\bactivity-alert\b/,
  );
  await expect(
    page.locator('wzc-camera-navigation button[data-value="camera.preview_3"]'),
  ).toHaveAttribute("aria-selected", "true");
  await publish("end");
  await expect(preview).toBeVisible();
});

test("Preview and focused Camera share outline and takeover settings", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const preview = page.locator("wzc-camera-preview");
  await preview
    .locator('[data-entity-id="camera.preview_3"]')
    .getByRole("button", { name: "Camera 3", exact: true })
    .click();
  const camera = page.locator("wzc-camera");
  await camera
    .locator(".swiper-slide-active wzc-camera-live .viewport")
    .hover();
  await page
    .locator("wzc-camera-switcher")
    .getByRole("button", { name: "Select camera", exact: true })
    .click();
  await page
    .locator("wzc-camera-switcher")
    .getByRole("option", { name: "All", exact: true })
    .click();
  await expect(preview).toBeVisible();
  await expect(
    preview.locator("wzc-activity-takeover-toggle button"),
  ).toBeEnabled();
  await expect(
    preview.locator("wzc-activity-takeover-toggle button"),
  ).toHaveAttribute("aria-pressed", "false");
  await page.locator("camera-optics-card").evaluate((element) => {
    const fixture = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    fixture.config = {
      ...fixture.config,
      alert_detection_highlight: "alerts",
      alert_detection_takeover: "detections",
      start_alert_takeover_on: true,
    };
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
      fixture.config,
    );
  });
  const notify = (
    entity: number,
    id: string,
    phase = "new",
    classification: "alert" | "detection" = "detection",
  ) =>
    page.evaluate(
      ({ entity, id, phase, classification }) => {
        (
          window as unknown as {
            previewFixture: {
              activity: Map<string, (notification: unknown) => void>;
            };
          }
        ).previewFixture.activity.get(`camera.preview_${entity}:reviews`)?.({
          cameraName: `preview_${entity}`,
          classification,
          id,
          phase,
          topic: "reviews",
        });
      },
      { entity, id, phase, classification },
    );
  const previewToggle = preview.locator("wzc-activity-takeover-toggle button");
  await expect(previewToggle).toHaveAttribute("aria-pressed", "true");
  await notify(3, "outline-only", "new", "alert");
  await expect(
    preview.locator('[data-entity-id="camera.preview_3"] .tile'),
  ).toHaveClass(/\balert\b/);
  await expect(preview).toBeVisible();
  await preview
    .getByRole("button", { name: "Turn alert takeover off", exact: true })
    .click();
  await expect(previewToggle).toHaveAttribute("aria-pressed", "false");
  await notify(3, "takeover-review");
  await expect(preview).toBeVisible();
  await page.evaluate(() => {
    const state = window as unknown as {
      previewFixture: {
        activitySubscriberSets: Map<string, Set<(value: unknown) => void>>;
      };
      previewSharedCallbacks: Map<
        string,
        readonly ((value: unknown) => void)[]
      >;
    };
    state.previewSharedCallbacks = new Map(
      [...state.previewFixture.activitySubscriberSets].map(
        ([key, callbacks]) => [key, [...callbacks]],
      ),
    );
  });
  await preview
    .getByRole("button", { name: "Turn alert takeover on", exact: true })
    .click();
  await expect(preview).toHaveCount(0);
  await expect(
    page
      .locator("wzc-camera-navigation")
      .locator('button[data-value="camera.preview_3"]'),
  ).toHaveAttribute("aria-selected", "true");
  const cameraToggle = page.locator(
    "wzc-toolbar wzc-activity-takeover-toggle button",
  );
  await expect(cameraToggle).toHaveAttribute("aria-pressed", "true");
  const carousel = camera.locator(".camera-carousel");
  await expect(carousel).toHaveClass(/\bactivity-alert\b/);
  await notify(4, "queued-review");
  await notify(3, "takeover-review", "end");
  await expect(
    page
      .locator("wzc-camera-navigation")
      .locator('button[data-value="camera.preview_4"]'),
  ).toHaveAttribute("aria-selected", "true");
  await expect(carousel).not.toHaveClass(/\bactivity-(alert|detection)\b/);
  await notify(4, "queued-review", "end");
  await expect(preview).toBeVisible();
  await expect(previewToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("wzc-camera-navigation")).toHaveCount(0);
  // Reviews legitimately subscribes while its camera page is displayed. The
  // original shared callbacks must survive, with no extra callbacks left in All.
  expect(
    await page.evaluate(() => {
      const state = window as unknown as {
        previewFixture: {
          activitySubscriberSets: Map<string, Set<(value: unknown) => void>>;
        };
        previewSharedCallbacks: Map<
          string,
          readonly ((value: unknown) => void)[]
        >;
      };
      return (
        state.previewSharedCallbacks.size === 8 &&
        [...state.previewSharedCallbacks].every(([key, original]) => {
          const current = state.previewFixture.activitySubscriberSets.get(key);
          return (
            current?.size === original.length &&
            original.every((callback) => current.has(callback))
          );
        })
      );
    }),
  ).toBe(true);
  await notify(3, "next-review");
  await expect(preview).toHaveCount(0);
  await page
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "All", exact: true })
    .click();
  await expect(preview).toBeVisible();
  await notify(3, "next-review", "update");
  await expect(preview).toBeVisible();
  await notify(4, "new-review");
  await expect(preview).toHaveCount(0);
  await expect(
    page
      .locator("wzc-camera-navigation")
      .locator('button[data-value="camera.preview_4"]'),
  ).toHaveAttribute("aria-selected", "true");
  await expect(cameraToggle).toHaveAttribute("aria-pressed", "true");
  await cameraToggle.click();
  await expect(preview).toBeVisible();
  await expect(previewToggle).toHaveAttribute("aria-pressed", "false");
});

for (const mode of ["auto", "fill_container", "fit_viewport"] as const) {
  test(`Preview ${mode} keeps list scrolling inside its Stage allocation`, async ({
    page,
  }) => {
    await installPreview(page, 1100);
    const card = page.locator("camera-optics-card");
    await card.evaluate((element, mode) => {
      const fixture = (
        window as unknown as {
          previewFixture: { config: Record<string, unknown> };
        }
      ).previewFixture;
      if (mode === "fill_container") {
        const parent = document.createElement("div");
        parent.style.cssText = "block-size:700px;inline-size:100%;";
        element.before(parent);
        parent.append(element);
      }
      fixture.config = {
        ...fixture.config,
        card_height_mode: mode,
        card_height_mode_phone: mode,
      };
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        fixture.config,
      );
    }, mode);
    const preview = page.locator("wzc-camera-preview");
    await expect(preview).toBeVisible();
    await showFullWidth(preview);
    await expect
      .poll(() =>
        preview
          .locator(".tiles")
          .evaluate((element) => element.scrollHeight - element.clientHeight),
      )
      .toBeGreaterThan(1);
    const geometry = await card.evaluate((element) => {
      const card = element.getBoundingClientRect();
      const preview = element.shadowRoot!.querySelector("wzc-camera-preview")!;
      const module = preview.getBoundingClientRect();
      const viewport = preview
        .shadowRoot!.querySelector(".tiles")!
        .getBoundingClientRect();
      return {
        card: { top: card.top, bottom: card.bottom, height: card.height },
        module: {
          top: module.top,
          bottom: module.bottom,
          height: module.height,
        },
        viewport: {
          top: viewport.top,
          bottom: viewport.bottom,
          height: viewport.height,
        },
      };
    });
    expect(geometry.viewport.bottom).toBeLessThanOrEqual(
      geometry.module.bottom + 1,
    );
    expect(geometry.module.bottom).toBeLessThanOrEqual(
      geometry.card.bottom + 1,
    );
    if (mode === "fit_viewport")
      expect(geometry.card.bottom).toBeLessThanOrEqual(901);
    if (mode === "fill_container")
      expect(geometry.card.height).toBeLessThanOrEqual(701);
    if (mode === "auto") {
      const max = await preview.locator(".tiles").evaluate((element) => {
        const style = getComputedStyle(element);
        return (
          parseFloat(style.maxBlockSize) +
          (style.boxSizing === "border-box"
            ? 0
            : parseFloat(style.paddingBlockStart) +
              parseFloat(style.paddingBlockEnd))
        );
      });
      expect(geometry.viewport.height).toBeLessThanOrEqual(max + 1);
    }
    const last = preview.locator("[data-entity-id]").last();
    await preview.locator(".tiles").evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    const [tile, viewport] = await Promise.all([
      last.boundingBox(),
      preview.locator(".tiles").boundingBox(),
    ]);
    expect(tile!.y + tile!.height).toBeLessThanOrEqual(
      viewport!.y + viewport!.height + 1,
    );
  });
}

test("retains a playing camera through repeated Preview round trips", async ({
  page,
}) => {
  await installPreview(page, 1100, false, 900, {
    realMedia: true,
    validateResume: true,
  });
  const target = page.locator(
    'wzc-camera-preview [data-entity-id="camera.preview_3"]',
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as unknown as {
            previewFixture: { activity: Map<string, unknown> };
          }
        ).previewFixture.activity.has("camera.preview_3:reviews"),
      ),
    )
    .toBe(true);
  await page.evaluate(() =>
    (
      window as unknown as {
        previewFixture: {
          activity: Map<string, (notification: unknown) => void>;
        };
      }
    ).previewFixture.activity.get("camera.preview_3:reviews")?.({
      cameraName: "preview_3",
      classification: "alert",
      id: "retention-review",
      phase: "new",
      topic: "reviews",
    }),
  );
  await expect
    .poll(() =>
      target
        .locator("video")
        .evaluateAll((elements) =>
          elements.some(
            (element) => (element as HTMLVideoElement).currentTime > 0,
          ),
        ),
    )
    .toBe(true);
  const createdFor = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            previewFixture: { created: string[] };
          }
        ).previewFixture.created.filter((id) => id === "camera.preview_3")
          .length,
    );
  const originalCount = await createdFor();
  for (let index = 0; index < 2; index += 1) {
    await target.getByRole("button", { name: "Camera 3", exact: true }).click();
    await expect(page.locator("wzc-camera")).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator("wzc-camera video")
          .evaluateAll((elements) =>
            elements.some(
              (element) =>
                (element as HTMLVideoElement).currentTime > 0 &&
                !(element as HTMLVideoElement).paused,
            ),
          ),
      )
      .toBe(true);
    await page.waitForTimeout(4500);
    expect(await createdFor()).toBe(originalCount);
    await page
      .locator("wzc-camera-navigation")
      .getByRole("tab", { name: "All", exact: true })
      .click();
    await expect(target).toBeVisible();
    expect(await createdFor()).toBe(originalCount);
  }
});
