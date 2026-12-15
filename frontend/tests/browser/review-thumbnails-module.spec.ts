import { expect, test, type Page } from "@playwright/test";
import type { ReviewItem } from "../../src/api/reviews";
import { installRecordings } from "./recording-history-fixture";

interface ThumbnailFixture {
  rows: Record<string, ReviewItem[]>;
  publish(entityId: string, item: ReviewItem): void;
}

test("a cold thumbnail module reserves its final row while its lazy entry loads", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/src/stage/modules/review-thumbnails/index.ts*",
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  const loading = installFeed(page);
  const module = page.locator('[data-module-type="review-thumbnails"]');
  try {
    await expect(module).toHaveClass(/placeable-loading/);
    expect((await module.boundingBox())!.height).toBe(104);
  } finally {
    release();
  }
  await loading;
  await expect(module).toHaveClass(/placeable-ready/);
  expect((await module.boundingBox())!.height).toBe(104);
});

async function installFeed(page: Page, scope: "active" | "all" = "active") {
  await installRecordings(page, { dark: false, cameraOnly: true });
  await page.evaluate(async (scope) => {
    const state = window as unknown as {
      recordingFixtureHass: {
        callWS(message: Record<string, unknown>): Promise<unknown>;
        connection: {
          subscribeMessage(
            callback: (value: unknown) => void,
            message: Record<string, unknown>,
          ): Promise<() => void>;
        };
      };
      thumbnailFixture: ThumbnailFixture;
    };
    const hass = state.recordingFixtureHass;
    const original = hass.callWS.bind(hass);
    const subscribe = hass.connection.subscribeMessage.bind(hass.connection);
    const sample = (
      (await original({ type: "camera_optics/reviews/list" })) as {
        items: ReviewItem[];
      }
    ).items[0]!;
    const rows: Record<string, ReviewItem[]> = Object.fromEntries(
      ["camera.front", "camera.back"].map((entityId) => [
        entityId,
        Array.from({ length: 73 }, (_, index) => ({
          ...sample,
          id: `${entityId}-${index}`,
          revision: `initial-${index}`,
          camera: entityId.slice(7),
          start_time: sample.start_time - index * 3600,
          end_time: sample.start_time - index * 3600 + 3,
        })),
      ]),
    );
    const listeners = new Map<string, Set<(value: unknown) => void>>();
    hass.connection.subscribeMessage = async (callback, message) => {
      if (
        message.type !== "camera_optics/activity/subscribe" ||
        message.kind !== "reviews"
      )
        return subscribe(callback, message);
      const key = String(message.entity_id);
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      set.add(callback);
      return () => set.delete(callback);
    };
    hass.callWS = async (message) => {
      if (message.type !== "camera_optics/reviews/list")
        return original(message);
      return {
        items: (rows[String(message.entity_id)] ?? [])
          .filter(
            (item) =>
              item.start_time < Number(message.before ?? Infinity) &&
              item.start_time >= Number(message.after ?? 0),
          )
          .slice(0, Number(message.limit ?? 500)),
      };
    };
    state.thumbnailFixture = {
      rows,
      publish(entityId, item) {
        rows[entityId] = [
          item,
          ...rows[entityId]!.filter(({ id }) => id !== item.id),
        ];
        for (const callback of listeners.get(entityId) ?? [])
          callback({
            topic: "reviews",
            cameraName: item.camera,
            phase: "update",
            review: item,
          });
      },
    };
    const card = document.querySelector("camera-optics-card") as HTMLElement & {
      setConfig(config: unknown): void;
    };
    card.setConfig({
      stage_type: "camera_only",
      card_height_mode: "auto",
      outer_padding: true,
      camera_only: { recent_alerts: scope, activity_carousel: "none" },
      cameras: [
        { entity_id: "camera.front", title: "Front" },
        { entity_id: "camera.back", title: "Back" },
      ],
    });
  }, scope);
  const module = page.locator('[data-module-type="review-thumbnails"]');
  await expect(module.locator(".tile").first()).toBeVisible();
  await page.locator("camera-optics-card").evaluate((card) => {
    // Model the native ha-card border style; the isolated HA fixture has no
    // native element stylesheet, while production ha-card supplies solid.
    (
      card.shadowRoot!.querySelector("ha-card") as HTMLElement
    ).style.borderStyle = "solid";
  });
  await module.scrollIntoViewIfNeeded();
  return module;
}

for (const width of [390, 1100]) {
  test(`portable thumbnails retain padding and can page through all history at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const module = await installFeed(page);
    const camera = (await page.locator("wzc-camera").boundingBox())!;
    const strip = (await module.boundingBox())!;
    expect(Math.abs(strip.x - camera.x)).toBeLessThan(1);
    expect(Math.abs(strip.width - camera.width)).toBeLessThan(1);
    await expect
      .poll(async () => (await module.boundingBox())!.height)
      .toBe(104);
    const next = module.getByRole("button", { name: "Next page", exact: true });
    for (let count = 0; count < 40; count++) {
      if (
        await module
          .locator('.tile[data-activity-id="camera.front-72"]')
          .isVisible()
      ) {
        const last = await module
          .locator('.tile[data-activity-id="camera.front-72"]')
          .boundingBox();
        if (
          last &&
          last.x >= strip.x &&
          last.x + last.width <= strip.x + strip.width + 1
        )
          break;
      }
      await expect(next).toBeEnabled();
      const before = await module
        .locator(".scroller")
        .evaluate((node) => node.scrollLeft);
      await next.click({ force: true });
      await expect
        .poll(() =>
          module.locator(".scroller").evaluate((node) => node.scrollLeft),
        )
        .toBeGreaterThan(before);
    }
    await expect(
      module.locator('.tile[data-activity-id="camera.front-72"]'),
    ).toBeInViewport();
    await expect(next).toBeDisabled();
    await expect(
      module.locator(".thumbnail-footer,.duration,.analysis-title"),
    ).toHaveCount(0);
    expect(
      await module
        .locator("wzc-activity-list")
        .evaluate(
          (element) =>
            (element as HTMLElement & { items: unknown[] }).items.length,
        ),
    ).toBe(73);
  });
}

test("new reviews and completed thumbnails update in All Cameras without a page refresh", async ({
  page,
}) => {
  const module = await installFeed(page, "all");
  let ready = false;
  let requests = 0;
  await page.route("**/new-review-thumbnail.svg", (route) => {
    requests++;
    return route.fulfill({
      contentType: "image/svg+xml",
      body: ready
        ? '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="104"><rect width="104" height="104" fill="green"/></svg>'
        : "incomplete",
    });
  });
  await page.evaluate(() => {
    const fixture = (
      window as unknown as { thumbnailFixture: ThumbnailFixture }
    ).thumbnailFixture;
    const item = fixture.rows["camera.back"]![0]!;
    fixture.publish("camera.back", {
      ...item,
      id: "new-review",
      revision: "draft",
      start_time: Date.now() / 1000 - 5,
      end_time: null,
      thumbnail_url: "/new-review-thumbnail.svg",
    });
  });
  const tile = module.locator('.tile[data-activity-id="new-review"]');
  await expect(tile).toBeInViewport();
  await expect.poll(() => requests).toBeGreaterThan(0);
  ready = true;
  await page.evaluate(() => {
    const fixture = (
      window as unknown as { thumbnailFixture: ThumbnailFixture }
    ).thumbnailFixture;
    const item = fixture.rows["camera.back"]!.find(
      ({ id }) => id === "new-review",
    )!;
    fixture.publish("camera.back", {
      ...item,
      revision: "finished",
      end_time: item.start_time + 3,
    });
  });
  await expect(tile.locator("img.thumbnail.loaded")).toBeVisible();
  await expect
    .poll(() =>
      tile
        .locator("img.thumbnail")
        .evaluate((image) => (image as HTMLImageElement).naturalWidth),
    )
    .toBe(104);
});

test("the same thumbnail module renders on two independent Stage Designs", async ({
  page,
}) => {
  await installFeed(page);
  await page.evaluate(async () => {
    const paths = [
      "/node_modules/lit/index.js",
      "/src/stage/layout-runtime.ts",
      "/src/stage/layout-runtime.styles.ts",
      "/src/styles/theme-tokens.ts",
      "/src/core/config.ts",
      "/src/core/home-assistant.ts",
      "/src/stage/built-in-stages/catalog.ts",
    ];
    const [
      { LitElement },
      { LayoutRuntime },
      { stageRuntimeStyles },
      { themeTokens },
      { normalizeCardConfig },
      { createHomeAssistantApi },
      { createBuiltInStageSet },
    ] = await Promise.all(paths.map((path) => import(path)));
    const hass = (window as unknown as { recordingFixtureHass: unknown })
      .recordingFixtureHass;
    const set = createBuiltInStageSet(
      normalizeCardConfig({
        stage_type: "camera_only",
        cameras: [{ entity_id: "camera.front" }],
      }),
    );
    const camera = set.designs[0].variants.default.root.children.find(
      (placement: { node: { moduleType?: string } }) =>
        placement.node.moduleType === "camera",
    ).node;
    class ThumbnailStage extends LitElement {
      static styles = [themeTokens, stageRuntimeStyles];
      readonly runtime = new LayoutRuntime(this);
      render() {
        return this.runtime.render();
      }
    }
    customElements.define(
      "test-thumbnail-stage",
      ThumbnailStage as unknown as CustomElementConstructor,
    );
    const host = document.createElement(
      "test-thumbnail-stage",
    ) as unknown as ThumbnailStage;
    (host as unknown as HTMLElement).style.cssText =
      "display:block;width:700px;max-width:100%";
    const designs = ["first-page", "second-page"].map((id) => {
      const variant = {
        root: {
          kind: "container",
          id: `${id}-root`,
          columns: 1,
          rows: ["content", "content"],
          children: [
            {
              grid: { row: 1, rowSpan: 1, column: 1, columnSpan: 1 },
              node: { ...camera, id: `${id}-camera` },
            },
            {
              grid: { row: 2, rowSpan: 1, column: 1, columnSpan: 1 },
              node: {
                id: `${id}-thumbnails`,
                kind: "module",
                moduleType: "review-thumbnails",
                config: { targetModuleId: `${id}-camera`, scope: "active" },
              },
            },
          ],
        },
      };
      return {
        id,
        name: id,
        revision: 0,
        schemaVersion: 4,
        stageType: "full",
        profiles: ["standard", "mobile"],
        variants: { default: variant, phone: variant },
      };
    });
    host.runtime.setRuntime(hass, createHomeAssistantApi(hass));
    host.runtime.setLayoutProfile({
      variantName: "default",
      presentation: "standard",
    });
    host.runtime.setStageSet(designs, {
      default: designs.map(({ id }) => id),
      phone: designs.map(({ id }) => id),
    });
    document.body.replaceChildren(host as unknown as Node);
  });
  const host = page.locator("test-thumbnail-stage");
  const module = host.locator('[data-module-type="review-thumbnails"]');
  await expect(module.locator(".tile").first()).toBeVisible();
  const first = (await module.boundingBox())!;
  await expect(module).toHaveAttribute(
    "data-layout-node",
    "first-page-thumbnails",
  );
  await host.evaluate((element) =>
    (
      element as HTMLElement & { runtime: { showStage(id: string): boolean } }
    ).runtime.showStage("second-page"),
  );
  await expect(module).toHaveAttribute(
    "data-layout-node",
    "second-page-thumbnails",
  );
  await expect(module.locator(".tile").first()).toBeVisible();
  const second = (await module.boundingBox())!;
  expect(second.height).toBe(104);
  expect(second.width).toBe(first.width);
  await expect(
    module.locator(".thumbnail-footer,.duration,.analysis-title"),
  ).toHaveCount(0);
});
