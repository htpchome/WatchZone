import { expect, test } from "@playwright/test";
import { installNativeCard } from "./native-card-fixture";
import { installRecordings } from "./recording-history-fixture";

for (const position of ["above", "below"] as const) {
  test(`Latest Ribbon renders ${position} Camera outside the padded card surface`, async ({
    page,
  }) => {
    await installNativeCard(page);
    await page.setViewportSize({ width: 1760, height: 1100 });
    await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      latestRibbonPosition: position,
      latestRibbonSize: "large",
      reviewCount: 20,
      annotatedSnapshot: "/history-thumbnail.svg?annotated=1",
      annotatedSnapshotCrop: [0.1, 0.2, 0.25, 0.45],
    });
    const card = page.locator("camera-optics-card");
    const ribbon = card.locator("wzc-latest-ribbon");
    const stage = card.locator("wzc-camera");
    const tiles = ribbon.locator(".tile");
    await expect(ribbon).toBeVisible();
    await expect(card.locator("ha-card wzc-latest-ribbon")).toHaveCount(0);
    for (const [width, count] of [
      [410, 3],
      [1100, 8],
      [1700, 13],
    ] as const) {
      await card.evaluate((element, width) => {
        element.style.inlineSize = `${width}px`;
      }, width);
      await expect(tiles).toHaveCount(count);
      const image = ribbon.locator("img.thumbnail.loaded").first();
      await expect(image).toHaveAttribute(
        "src",
        "/history-thumbnail.svg?annotated=1",
      );
      await expect(image).toHaveCSS("object-fit", "cover");
      const [cameraBox, ribbonBox, tile] = await Promise.all([
        stage.boundingBox(),
        ribbon.boundingBox(),
        tiles.first().boundingBox(),
      ]);
      expect(ribbonBox!.x).toBeCloseTo(cameraBox!.x, 0);
      expect(ribbonBox!.width).toBeCloseTo(cameraBox!.width, 0);
      expect(tile!.width).toBeCloseTo(tile!.height, 0);
      const frame = (await image.boundingBox())!;
      expect(frame.width / tile!.width).toBeCloseTo(4, 1);
      expect((tile!.x - frame.x) / frame.width).toBeCloseTo(0.1, 2);
      expect((tile!.y - frame.y) / frame.height).toBeCloseTo(0.2, 2);
      if (position === "above")
        expect(ribbonBox!.y + ribbonBox!.height).toBeLessThan(cameraBox!.y);
      else
        expect(ribbonBox!.y).toBeGreaterThan(cameraBox!.y + cameraBox!.height);
    }
    await expect(ribbon.locator(".scroller")).toHaveCount(0);
    await page.evaluate(() => {
      (
        window as unknown as { recordingFixturePublishReview(): void }
      ).recordingFixturePublishReview();
    });
    await expect(tiles.first()).toHaveAttribute(
      "data-activity-id",
      "new-review",
    );
    await expect(tiles).toHaveCount(13);
  });
}

for (const [position, phone] of [
  ["above", false],
  ["below", false],
  ["below", true],
] as const) {
  test(`Latest Ribbon ${position} Camera follows the ${phone ? "mobile" : "standard"} Card Padding setting`, async ({
    page,
  }) => {
    await installNativeCard(page);
    await page.setViewportSize({ width: phone ? 390 : 1100, height: 900 });
    await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      latestRibbonPosition: position,
      phone,
    });
    const card = page.locator("camera-optics-card");
    const exterior = card.locator(".stage-exterior");
    const stage = card.locator("wzc-camera");
    const ribbon = exterior.locator("wzc-latest-ribbon");
    for (const enabled of [true, false, true]) {
      await card.evaluate(
        (element, { enabled, phone, position }) => {
          const cardElement = element as HTMLElement & {
            setConfig(config: unknown): void;
          };
          cardElement.style.setProperty("--ha-space-4", "22px");
          cardElement.setConfig({
            type: "custom:camera-optics-card",
            stage_type: "camera_only",
            edge_to_edge_phone: false,
            outer_padding: phone ? !enabled : enabled,
            outer_padding_phone: phone ? enabled : !enabled,
            latest_ribbon_position: position,
            cameras: [{ entity_id: "camera.front", title: "Front porch" }],
          });
        },
        { enabled, phone, position },
      );
      const padding = enabled ? "22px" : "0px";
      const frame = card.locator("ha-card");
      const borderWidth = phone ? "0px" : "1px";
      await expect(frame).toHaveCSS("padding-left", padding);
      await expect(frame).toHaveCSS("border-left-width", borderWidth);
      await expect(exterior).toHaveCSS("padding-left", padding);
      await expect(exterior).toHaveCSS("padding-right", padding);
      await expect(exterior).toHaveCSS("border-left-width", borderWidth);
      const [cameraBox, ribbonBox] = await Promise.all([
        stage.boundingBox(),
        ribbon.boundingBox(),
      ]);
      expect(ribbonBox!.x).toBeCloseTo(cameraBox!.x, 0);
      expect(ribbonBox!.width).toBeCloseTo(cameraBox!.width, 0);
    }
  });
}

test("Latest Ribbon recomputes tile size and count at a fixed card width", async ({
  page,
}) => {
  await installNativeCard(page);
  await page.setViewportSize({ width: 1032, height: 900 });
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    latestRibbonPosition: "below",
    reviewCount: 20,
  });
  const card = page.locator("camera-optics-card");
  const ribbon = card.locator("wzc-latest-ribbon");
  const tiles = ribbon.locator(".tile");
  await expect(tiles).toHaveCount(9);
  const ribbonElement = await ribbon.elementHandle();
  const medium = (await tiles.first().boundingBox())!;
  expect(medium.width).toBeCloseTo(104, 0);
  for (const [size, count] of [
    ["small", 11],
    ["large", 7],
  ] as const) {
    await card.evaluate((element, size) => {
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        {
          type: "custom:camera-optics-card",
          stage_type: "camera_only",
          latest_ribbon_position: "below",
          latest_ribbon_size: size,
          cameras: [
            { entity_id: "camera.front", title: "Front porch" },
            { entity_id: "camera.back", title: "Back porch" },
          ],
        },
      );
    }, size);
    await expect(tiles).toHaveCount(count);
    expect(await ribbonElement.evaluate((element) => element.isConnected)).toBe(
      true,
    );
    const tile = (await tiles.first().boundingBox())!;
    expect(tile.width).toBeCloseTo(tile.height, 0);
    if (size === "small") {
      expect(tile.width).toBeGreaterThanOrEqual(82);
      expect(tile.width).toBeLessThanOrEqual(88);
      expect(tile.width).toBeLessThan(medium.width);
    } else {
      expect(tile.width).toBeGreaterThan(medium.width);
    }
  }
});

test("Latest Ribbon falls back to Review thumbnails and plays inline previews on hover and long press", async ({
  page,
}) => {
  await page.setViewportSize({ width: 850, height: 900 });
  await page.route("**/unavailable-snapshot.jpg", (route) =>
    route.fulfill({ status: 404 }),
  );
  await installRecordings(page, {
    cameraOnly: true,
    dark: false,
    latestRibbonPosition: "below",
    annotatedSnapshot: "/unavailable-snapshot.jpg",
    annotatedSnapshotCrop: [0.1, 0.2, 0.25, 0.45],
    previewUrl: "/history-thumbnail.svg?preview=1",
  });
  const ribbon = page.locator("wzc-latest-ribbon");
  const thumb = ribbon.locator(".thumbnail-wrap").first();
  await expect(thumb.locator("img.thumbnail.loaded")).toHaveAttribute(
    "src",
    "/history-thumbnail.svg",
  );
  await thumb.hover({ force: true });
  await expect(thumb.locator(".inline-preview")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await expect(ribbon.locator(".thumbnail-preview")).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect(thumb.locator(".inline-preview")).toHaveCount(0);
  const bounds = (await thumb.boundingBox())!;
  const touch = {
    bubbles: true,
    isPrimary: true,
    button: 0,
    pointerId: 41,
    pointerType: "touch",
    clientX: bounds.x + bounds.width / 2,
    clientY: bounds.y + bounds.height / 2,
  };
  await thumb.dispatchEvent("pointerdown", touch);
  await expect(thumb.locator(".inline-preview")).toHaveAttribute(
    "src",
    /^blob:/,
  );
  await thumb.dispatchEvent("pointerup", touch);
  await expect(thumb.locator(".inline-preview")).toHaveCount(0);
});

test("Latest Ribbon is optional in Camera Only", async ({ page }) => {
  await installRecordings(page, { cameraOnly: true, dark: false });
  await expect(page.locator("wzc-camera")).toBeVisible();
  await expect(page.locator("wzc-latest-ribbon, .stage-exterior")).toHaveCount(
    0,
  );
});

test("Latest Ribbon Standard uses the regular thumbnail even when a focused crop is available", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    latestRibbonPosition: "below",
    annotatedSnapshot: "/history-thumbnail.svg?annotated=1",
    annotatedSnapshotCrop: [0.1, 0.2, 0.25, 0.45],
  });
  const card = page.locator("camera-optics-card");
  const image = card.locator("wzc-latest-ribbon img.thumbnail.loaded").first();
  await expect(image).toHaveAttribute(
    "src",
    "/history-thumbnail.svg?annotated=1",
  );
  await card.evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      latest_ribbon_position: "below",
      latest_ribbon_bounding_boxes: false,
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
  await expect(image).toHaveAttribute("src", "/history-thumbnail.svg");
  await expect(image).toHaveCSS("object-fit", "cover");
  const box = (await image.boundingBox())!;
  expect(box.width).toBeCloseTo(box.height, 0);
});

test("Latest Ribbon defaults to all cameras and can follow the active camera", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    latestRibbonPosition: "below",
    backReviewCount: 1,
  });
  const card = page.locator("camera-optics-card");
  const tiles = card.locator("wzc-latest-ribbon .tile");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.first()).toHaveAttribute(
    "data-activity-id",
    "back-review-1",
  );
  await page.evaluate(() => {
    (
      window as unknown as {
        recordingFixturePublishReview(camera: string): void;
      }
    ).recordingFixturePublishReview("back");
  });
  await expect(tiles.first()).toHaveAttribute(
    "data-activity-id",
    "new-back-review",
  );
  await expect(
    tiles.first().getByRole("button", { name: /Back porch/ }),
  ).toBeVisible();

  await card.evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      latest_ribbon_position: "below",
      latest_ribbon_data: "active_camera",
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toHaveAttribute("data-activity-id", "review-2");
  await card.locator("wzc-camera").hover();
  await card.getByRole("button", { name: "Next camera", exact: true }).click();
  await expect(tiles).toHaveCount(2);
  await expect(tiles.first()).toHaveAttribute(
    "data-activity-id",
    "new-back-review",
  );
});

test("Latest Ribbon marks a live review and upgrades its thumbnail after completion", async ({
  page,
}) => {
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    latestRibbonPosition: "below",
  });
  await page.route("**/history-thumbnail.svg?active=1", (route) =>
    route.fulfill({ status: 404 }),
  );
  const ribbon = page.locator("wzc-latest-ribbon");
  const first = ribbon.locator(".tile").first();
  await expect(first.locator(".thumbnail.loaded")).toBeVisible();

  const publish = (step: "active" | "finish" | "loaded") =>
    page.evaluate((step) => {
      (
        window as unknown as {
          recordingFixturePublishReview(camera: string, step: string): void;
        }
      ).recordingFixturePublishReview("front", step);
    }, step);

  await publish("active");
  await expect(first).toHaveAttribute("data-activity-id", "new-review");
  await expect(first.getByText("In progress", { exact: true })).toBeVisible();
  await expect(first.locator(".placeholder")).toBeVisible();

  await publish("finish");
  // The first list response after the completion notification still reports the draft.
  await expect(ribbon.locator("section.ribbon")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(first.locator(".thumbnail.loaded")).toHaveAttribute(
    "src",
    "/history-thumbnail.svg?finished=1",
  );
  await expect(first.getByText("In progress", { exact: true })).toHaveCount(0);

  await publish("loaded");
  await expect(first.locator(".thumbnail.loaded")).toHaveAttribute(
    "src",
    "/history-thumbnail.svg?final=1",
  );
  await expect(first).toHaveAttribute("data-activity-id", "new-review");
});

test("Latest Ribbon can fall back to a review snapshot while its thumbnail is unavailable", async ({
  page,
}) => {
  await page.route("**/unavailable-review-thumbnail.webp", (route) =>
    route.fulfill({ status: 404 }),
  );
  await installRecordings(page, {
    dark: false,
    cameraOnly: true,
    latestRibbonPosition: "below",
    reviewThumbnail: "/unavailable-review-thumbnail.webp",
    reviewSnapshot: "/history-thumbnail.svg?snapshot=1",
  });
  await expect(
    page
      .locator("wzc-latest-ribbon .tile")
      .first()
      .locator("img.thumbnail.loaded"),
  ).toHaveAttribute("src", "/history-thumbnail.svg?snapshot=1");
});

for (const [scenario, annotatedSnapshot, annotatedSnapshotCrop] of [
  ["missing", undefined, undefined],
  ["missing crop coordinates", "/history-thumbnail.svg?annotated=1", undefined],
  ["unavailable", "/unavailable-snapshot.jpg", [0.1, 0.2, 0.25, 0.45]],
  ["already cropped", "/history-thumbnail.svg?annotated=1", [0, 0, 0.5, 0.5]],
] as const) {
  test(`Latest Ribbon uses the regular thumbnail if the annotated variant is ${scenario}`, async ({
    page,
  }) => {
    await page.route("**/unavailable-snapshot.jpg", (route) =>
      route.fulfill({ status: 404 }),
    );
    const reviewSnapshot = "/history-thumbnail.svg?snapshot=1";
    await installRecordings(page, {
      dark: false,
      cameraOnly: true,
      latestRibbonPosition: "above",
      reviewSnapshot,
      annotatedSnapshot,
      annotatedSnapshotCrop,
    });
    const image = page
      .locator("wzc-latest-ribbon img.thumbnail.loaded")
      .first();
    await expect(image).toHaveAttribute("src", "/history-thumbnail.svg");
    await expect(image).toHaveCSS("object-fit", "cover");
  });
}

test("Latest Ribbon honors the Reviews timelapse setting", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 900 });
  await installRecordings(page, {
    cameraOnly: true,
    dark: false,
    latestRibbonPosition: "above",
    hoverPreviewEnabled: false,
    previewUrl: "/history-thumbnail.svg?preview=1",
  });
  const thumb = page.locator("wzc-latest-ribbon .thumbnail-wrap").first();
  await expect(thumb.locator("img.thumbnail.loaded")).toBeVisible();
  const previews = await page
    .locator("wzc-latest-ribbon wzc-activity-list")
    .evaluate((list) =>
      (
        list as HTMLElement & {
          items: { hoverPreviewUrl: string | null }[];
        }
      ).items.map(({ hoverPreviewUrl }) => hoverPreviewUrl),
    );
  expect(previews.length).toBeGreaterThan(0);
  expect(previews.every((preview) => preview === null)).toBe(true);
  await thumb.hover({ force: true });
  await expect(thumb.locator(".inline-preview")).toHaveCount(0);
});
