import { expect, test, type Locator, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function expectReachableEnd(
  page: Page,
  module: Locator,
  tiles: Locator,
  height: number,
  safeBottom: number,
) {
  const parent = (await module.boundingBox())!;
  const viewport = (await module.locator(".viewport").boundingBox())!;
  expect(viewport.y + viewport.height).toBeLessThanOrEqual(
    parent.y + parent.height + 1,
  );
  expect(viewport.y + viewport.height).toBeLessThanOrEqual(height + 1);
  const scroller = module.locator(".scroller");
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  const tile = tiles.last();
  await expect(tile).toBeVisible();
  const last = (await tile.boundingBox())!;
  const scroll = (await scroller.boundingBox())!;
  expect(last.y).toBeGreaterThanOrEqual(scroll.y - 1);
  expect(last.y + last.height).toBeLessThanOrEqual(height - safeBottom + 1);
  expect(
    await tile.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const target = (element.getRootNode() as ShadowRoot).elementFromPoint(
        box.x + box.width / 2,
        box.bottom - 3,
      );
      return !!target && (element === target || element.contains(target));
    }),
  ).toBe(true);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
}

for (const client of ["iphone", "android"] as const) {
  for (const height of [640, 844]) {
    test(`Companion ${client} ${height}px keeps media allocation and list ends inside its fixed window`, async ({
      page,
    }, testInfo) => {
      const safeBottom = client === "iphone" ? 34 : 26;
      await page.setViewportSize({ width: 390, height });
      await page.addInitScript((client) => {
        Object.defineProperty(navigator, "userAgent", {
          configurable: true,
          value:
            client === "iphone"
              ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
              : "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Mobile Home Assistant/2026.9",
        });
        Object.defineProperty(navigator, "maxTouchPoints", {
          configurable: true,
          value: 5,
        });
        Object.defineProperty(navigator, "userAgentData", {
          configurable: true,
          value: {
            mobile: true,
            platform: client === "iphone" ? "iOS" : "Android",
          },
        });
        (window as typeof window & { externalApp: object }).externalApp = {};
      }, client);
      const recordings = await installRecordings(page, {
        dark: false,
        hourCount: 12,
        reviewCount: 12,
      });
      await page
        .locator("camera-optics-card")
        .evaluate(async (element, safeBottom) => {
          const view = document.createElement("main");
          view.style.cssText = `position:fixed;inset:0;overflow:hidden;padding:56px 0 ${safeBottom}px;box-sizing:border-box`;
          element.replaceWith(view);
          view.append(element);
          document.documentElement.style.setProperty(
            "--safe-area-inset-bottom",
            `${safeBottom}px`,
          );
          const card = element as HTMLElement & {
            setConfig(config: unknown): void;
            updateComplete: Promise<boolean>;
          };
          card.setConfig({
            type: "custom:camera-optics-card",
            card_height_mode_phone: "fit_viewport",
            cameras: [
              { entity_id: "camera.front", title: "Front porch" },
              { entity_id: "camera.back", title: "Back porch" },
            ],
          });
          await card.updateComplete;
        }, safeBottom);
      const card = page.locator("camera-optics-card");
      await expect(card).toHaveClass(/companion-edge-to-edge-fit-viewport/);
      await expect
        .poll(async () => {
          const box = (await card.boundingBox())!;
          return Math.round(box.y + box.height);
        })
        .toBe(height);
      await expect(recordings.locator(".tile:not(.skeleton)")).toHaveCount(12);
      await expectReachableEnd(
        page,
        recordings,
        recordings.locator(".tile:not(.skeleton)"),
        height,
        safeBottom,
      );
      const navigation = recordings.locator("wzc-recording-navigation");
      await navigation
        .getByRole("tab", { name: "Timeline", exact: true })
        .click();
      const timeline = recordings.locator("wzc-timeline");
      await expect(timeline).toBeVisible();
      const rail = (await timeline.boundingBox())!;
      const playhead = (await timeline.locator(".playhead").boundingBox())!;
      expect(rail.y + rail.height).toBeLessThanOrEqual(height - safeBottom + 1);
      expect(playhead.y + playhead.height / 2).toBeCloseTo(
        rail.y + rail.height / 2,
        0,
      );
      const tools = recordings.locator(".timeline-tools");
      const toolsBox = (await tools.boundingBox())!;
      expect(toolsBox.y + toolsBox.height).toBeLessThanOrEqual(
        height - safeBottom + 1,
      );
      for (const button of await tools.getByRole("button").all()) {
        await button.evaluate((element) =>
          element.scrollIntoView({ block: "nearest" }),
        );
        const bounds = (await button.boundingBox())!;
        expect(bounds.y).toBeGreaterThanOrEqual(toolsBox.y - 1);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(
          height - safeBottom + 1,
        );
      }
      const modules = page.getByRole("navigation", {
        name: "Activity modules",
        exact: true,
      });
      await modules
        .getByRole("button", { name: "Reviews", exact: true })
        .click();
      const reviews = page.locator("wzc-activity-list");
      await expect(reviews.locator(".tile:not(.skeleton)")).toHaveCount(12);
      await expectReachableEnd(
        page,
        reviews,
        reviews.locator(".tile:not(.skeleton)"),
        height,
        safeBottom,
      );
      await page.screenshot({
        path: testInfo.outputPath("companion-final-review.png"),
      });
    });
  }
}
