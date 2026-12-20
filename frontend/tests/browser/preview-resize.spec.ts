import { expect, test, type Locator, type Page } from "@playwright/test";

async function paintedPixel(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const screenshot = await page.screenshot();
  return page.evaluate(
    async ({ screenshot, x, y }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${screenshot}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      return [
        ...context.getImageData(
          Math.round((x * image.naturalWidth) / innerWidth),
          Math.round((y * image.naturalHeight) / innerHeight),
          1,
          1,
        ).data,
      ];
    },
    {
      screenshot: screenshot.toString("base64"),
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    },
  );
}

async function standaloneTile(page: Page) {
  await page.goto("/");
  await page.addScriptTag({
    type: "module",
    content: 'import "/src/stage/modules/camera-preview/preview-tile.ts";',
  });
  await page.waitForFunction(() => customElements.get("wzc-preview-tile"));
  await page.evaluate(() => {
    const tile = document.createElement("wzc-preview-tile") as HTMLElement & {
      camera: unknown;
      hass: unknown;
      visible: boolean;
    };
    tile.id = "atomic-snapshot";
    tile.style.width = "320px";
    tile.camera = {
      entity_id: "camera.atomic",
      connection: "home_assistant",
      low_latency_hls: true,
      lights: [],
    };
    tile.hass = {
      states: {
        "camera.atomic": {
          entity_id: "camera.atomic",
          state: "streaming",
          attributes: { entity_picture: "/still-initial.svg" },
        },
      },
      hassUrl: (path: string) => path,
    };
    tile.visible = true;
    document.body.replaceChildren(tile);
  });
  const tile = page.locator("#atomic-snapshot");
  await expect
    .poll(() =>
      tile.locator("img.poster").evaluate((element) => {
        const image = element as HTMLImageElement;
        return image.complete && image.naturalWidth > 0;
      }),
    )
    .toBe(true);
  return tile;
}

async function changeStill(tile: Locator, path: string) {
  await tile.evaluate((element, path) => {
    const tile = element as HTMLElement & {
      hass: { states: Record<string, { attributes: Record<string, unknown> }> };
    };
    tile.hass = {
      ...tile.hass,
      states: {
        ...tile.hass.states,
        "camera.atomic": {
          ...tile.hass.states["camera.atomic"],
          attributes: { entity_picture: path },
        },
      },
    };
  }, path);
}

test("Preview retains decoded snapshot pixels while replacing a source and rejects invalid images", async ({
  page,
}) => {
  let release: (() => void) | undefined;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/still-initial.svg", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#1e8c5a"/></svg>',
    }),
  );
  await page.route("**/still-next.svg", async (route) => {
    await pending;
    await route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#c84e35"/></svg>',
    });
  });
  await page.route("**/still-invalid.svg", (route) =>
    route.fulfill({ contentType: "image/jpeg", body: "invalid camera image" }),
  );
  try {
    const tile = await standaloneTile(page);
    const picture = tile.locator(".picture");
    expect(await paintedPixel(page, picture)).toEqual([30, 140, 90, 255]);
    const firstSource = await tile.locator("img.poster").getAttribute("src");
    await changeStill(tile, "/still-next.svg");
    await expect(tile.locator("img.poster")).toHaveAttribute(
      "src",
      firstSource!,
    );
    expect(await paintedPixel(page, picture)).toEqual([30, 140, 90, 255]);
    release?.();
    await expect(tile.locator("img.poster")).not.toHaveAttribute(
      "src",
      firstSource!,
    );
    await expect
      .poll(() => paintedPixel(page, picture))
      .toEqual([200, 78, 53, 255]);
    const secondSource = await tile.locator("img.poster").getAttribute("src");
    await changeStill(tile, "/still-invalid.svg");
    await expect(tile.locator(".status")).toHaveText("Snapshot unavailable");
    await expect(tile.locator("img.poster")).toHaveAttribute(
      "src",
      secondSource!,
    );
    expect(await paintedPixel(page, picture)).toEqual([200, 78, 53, 255]);
  } finally {
    release?.();
  }
});

test("Preview keeps decoded stills and retained live pixels through repeated viewport changes", async ({
  page,
}) => {
  const { installPreview } = await import("./preview-fixture");
  await installPreview(page, 1100, false, 900, { realMedia: true });
  const preview = page.locator("wzc-camera-preview");
  const snapshot = preview.locator('[data-entity-id="camera.preview_1"]');
  const live = preview.locator('[data-entity-id="camera.preview_3"]');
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
  await page.evaluate(() => {
    (
      window as unknown as {
        previewFixture: {
          activity: Map<string, (notification: unknown) => void>;
        };
      }
    ).previewFixture.activity.get("camera.preview_3:reviews")?.({
      cameraName: "preview_3",
      classification: "alert",
      id: "resize-review",
      phase: "new",
      topic: "reviews",
    });
  });
  await expect
    .poll(() =>
      live
        .locator("video")
        .evaluateAll((elements) =>
          elements.some(
            (element) =>
              (element as HTMLVideoElement).readyState >= 2 &&
              element.isConnected,
          ),
        ),
    )
    .toBe(true);
  await snapshot.evaluate((element) => {
    element.setAttribute("data-resize-identity", "stable");
  });
  const creations = () =>
    page.evaluate(
      () =>
        (
          window as unknown as { previewFixture: { created: string[] } }
        ).previewFixture.created.filter(
          (entityId) => entityId === "camera.preview_3",
        ).length,
    );
  const baseline = await creations();
  for (const size of [
    { width: 760, height: 900 },
    { width: 390, height: 900 },
    { width: 1100, height: 900 },
    { width: 844, height: 390 },
    { width: 600, height: 900 },
    { width: 390, height: 900 },
    { width: 1100, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await expect(snapshot).toHaveAttribute("data-resize-identity", "stable");
    const image = snapshot.locator("img.poster");
    await expect
      .poll(() =>
        image.evaluate((element) => {
          const image = element as HTMLImageElement;
          return (
            image.complete &&
            image.naturalWidth === 320 &&
            image.naturalHeight === 180
          );
        }),
      )
      .toBe(true);
    const bounds = await snapshot.evaluate(async (element) => {
      const samples: Array<{ picture: DOMRect; media: DOMRect }> = [];
      for (let frame = 0; frame < 12; frame++) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
        samples.push({
          picture: element
            .shadowRoot!.querySelector(".picture")!
            .getBoundingClientRect(),
          media: element
            .shadowRoot!.querySelector("wzc-camera-live")!
            .shadowRoot!.querySelector(".media-surface")!
            .getBoundingClientRect(),
        });
      }
      return samples.map(({ picture, media }) => ({
        x: picture.x,
        y: picture.y,
        width: picture.width,
        height: picture.height,
        mediaX: media.x,
        mediaY: media.y,
        mediaWidth: media.width,
        mediaHeight: media.height,
      }));
    });
    const settled = bounds.slice(-6);
    for (const sample of settled) {
      expect(sample.width).toBeGreaterThan(0);
      expect(Math.abs(sample.height / sample.width - 9 / 16)).toBeLessThan(
        0.01,
      );
      for (const key of ["x", "y", "width", "height"] as const)
        expect(
          Math.abs(sample[key] - settled[0][key]),
          `stable ${key} after resize ${size.width}`,
        ).toBeLessThanOrEqual(0.5);
      expect(Math.abs(sample.mediaX - sample.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(sample.mediaY - sample.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(sample.mediaWidth - sample.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(sample.mediaHeight - sample.height)).toBeLessThanOrEqual(
        1,
      );
    }
    await page.mouse.move(0, 0);
    expect(await paintedPixel(page, snapshot.locator(".picture"))).toEqual([
      85, 102, 119, 255,
    ]);
    const rect = await live.locator(".picture").boundingBox();
    const visible = await live.evaluate(
      (element) => (element as HTMLElement & { visible: boolean }).visible,
    );
    if (visible && rect && rect.y + rect.height / 2 < size.height) {
      await expect
        .poll(() =>
          live
            .locator("video")
            .evaluateAll((elements) =>
              elements.some(
                (element) =>
                  (element as HTMLVideoElement).readyState >= 2 &&
                  element.isConnected,
              ),
            ),
        )
        .toBe(true);
      const pixel = await paintedPixel(page, live.locator(".picture"));
      expect(
        pixel.slice(0, 3).every((value) => value >= 245),
        "live camera is not a white surface",
      ).toBe(false);
      expect(pixel[3]).toBe(255);
    }
  }
  expect(await creations()).toBe(baseline);
});

test("Preview paints every live camera after grid reflow and offscreen return", async ({
  page,
}) => {
  test.setTimeout(60_000);
  const { installPreview } = await import("./preview-fixture");
  await installPreview(page, 1100, false, 900, { realMedia: true });
  await page.locator("camera-optics-card").evaluate((element) => {
    const fixture = (
      window as unknown as {
        previewFixture: { config: Record<string, unknown> };
      }
    ).previewFixture;
    (element as HTMLElement & { setConfig(value: unknown): void }).setConfig({
      ...fixture.config,
      preview_page: { live: "always" },
    });
  });
  const tiles = page.locator("wzc-camera-preview wzc-preview-tile");
  for (const width of [1100, 390, 1700, 600, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    for (let index = 0; index < (await tiles.count()); index++) {
      const tile = tiles.nth(index);
      await tile.locator(".picture").scrollIntoViewIfNeeded();
      const presentation = tile.locator("wzc-camera-live");
      await expect(presentation.locator(".viewport")).not.toHaveAttribute(
        "tabindex",
      );
      await expect(presentation.locator(".viewport")).not.toHaveAttribute(
        "aria-keyshortcuts",
      );
      await expect(presentation.locator(".media-surface")).toHaveCSS(
        "transform",
        "none",
      );
      await expect(presentation.locator(".media-surface")).toHaveCSS(
        "will-change",
        "auto",
      );
      await expect
        .poll(() =>
          tile.locator("video").evaluateAll((elements) =>
            elements.some((element) => {
              const video = element as HTMLVideoElement;
              return (
                video.readyState >= 2 &&
                video.isConnected &&
                !video.closest(".candidate") &&
                getComputedStyle(video).opacity !== "0"
              );
            }),
          ),
        )
        .toBe(true);
      const pixel = await paintedPixel(page, tile.locator(".picture"));
      expect(
        pixel.slice(0, 3).every((value) => value >= 245),
        `camera ${index + 1} is not white at ${width}px`,
      ).toBe(false);
    }
  }
});
