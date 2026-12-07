import { expect, test } from "@playwright/test";

test("applies the latest card configuration when the lazy Stage catalog resolves", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/src/stage/built-in-stages/catalog.ts*",
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & { setConfig(config: unknown): void };
    card.setConfig({
      cameras: [{ entity_id: "camera.old", title: "Old camera" }],
    });
    card.setConfig({
      cameras: [{ entity_id: "camera.latest", title: "Latest camera" }],
    });
  });
  await expect(page.locator("wzc-camera-navigation")).toHaveCount(0);
  release();
  await expect(
    page.locator('wzc-camera-navigation button[data-value="camera.latest"]'),
  ).toHaveText("Latest camera");
  await expect(
    page.locator('wzc-camera-navigation button[data-value="camera.old"]'),
  ).toHaveCount(0);
});

test("does not mount Stage content after a pending catalog card disconnects", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/src/stage/built-in-stages/catalog.ts*",
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & { setConfig(config: unknown): void };
    card.setConfig({
      cameras: [{ entity_id: "camera.latest", title: "Latest camera" }],
    });
    (
      window as unknown as { pendingCatalogCard: HTMLElement }
    ).pendingCatalogCard = card;
    card.remove();
  });
  release();
  await page.evaluate(async () => {
    const catalogPath = "/src/stage/built-in-stages/catalog.ts";
    await import(catalogPath);
    await Promise.resolve();
    const card = (window as unknown as { pendingCatalogCard: HTMLElement })
      .pendingCatalogCard;
    if (card.shadowRoot?.querySelector(".stage-grid"))
      throw new Error("Detached card mounted a late Stage");
    document.body.append(card);
  });
  await expect(
    page.locator('wzc-camera-navigation button[data-value="camera.latest"]'),
  ).toHaveText("Latest camera");
});
