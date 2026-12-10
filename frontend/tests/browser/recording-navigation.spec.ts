import { expect, test, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

async function installNavigation(page: Page) {
  await installRecordings(page, { dark: false });
  await page.locator("wzc-recording-navigation").evaluate(async (element) => {
    const exportsSource = "/src/stage/modules/exports/exports.ts";
    const selectionSource = "/src/stage/camera-selection-context.ts";
    const { ExportsModule } = await import(exportsSource);
    const { CameraSelectionContext } = await import(selectionSource);
    const selection = new CameraSelectionContext();
    selection.publish(
      "camera",
      {},
      {
        items: [{ entityId: "camera.front", label: "Front" }],
        activeEntityId: "camera.front",
      },
    );
    const exports = new ExportsModule();
    exports.targetModuleId = "camera";
    exports.cameraSelection = selection;
    exports.api = {
      identity: {},
      resolveUrl: (path: string) => path,
      callWS: async ({ type }: { type: string }) =>
        type.endsWith("cases/list")
          ? {
              scopes: [
                { id: "scope", entity_id: "camera.front", name: "Source" },
              ],
              items: [
                {
                  id: "case",
                  name: "Case",
                  scope_id: "scope",
                  entity_id: "camera.front",
                  created_time: 1,
                  updated_time: 1,
                },
              ],
            }
          : { items: [] },
    };
    const card = document.querySelector("camera-optics-card")!;
    const navigation = element as HTMLElement & {
      previousDate?: string;
      nextDate?: string;
      dateLabel: string;
      locale: unknown;
    };
    navigation.previousDate = "2026-12-03";
    navigation.nextDate = "2026-12-05";
    navigation.dateLabel = "Friday, Dec 4";
    navigation.locale = { language: "en", time_zone: "UTC" };
    const intents: unknown[] = [];
    navigation.addEventListener("wzc-recording-navigation", (event: Event) =>
      intents.push((event as CustomEvent).detail),
    );
    (window as unknown as { navigationIntents: unknown[] }).navigationIntents =
      intents;
    navigation.style.inlineSize = "900px";
    exports.style.cssText = "inline-size:900px;block-size:400px";
    document.body.style.cssText =
      "margin:16px;--wzc-font-family:Arial,sans-serif;--wzc-font-size-medium:16px;--wzc-font-size-small:12px;--wzc-font-weight-semibold:600;--wzc-color-primary:rgb(0,130,170);--wzc-color-text-1:rgb(30,30,30);--wzc-color-text-2:rgb(80,80,80);--wzc-color-fill-primary:rgba(0,130,170,.16);--wzc-radius-pill:999px;--wzc-color-text-reversed:rgb(255,255,255);--wzc-color-primary-dark:rgb(0,100,140);--wzc-control-disabled-opacity:.55;--wzc-round-button-background:rgb(80,80,80);--wzc-round-button-color:rgb(245,245,245);--wzc-export-list-padding:4px;";
    for (const [token, value] of Object.entries({
      "--wzc-font-size-medium": "16px",
      "--wzc-color-primary": "rgb(0, 130, 170)",
      "--wzc-color-primary-dark": "rgb(0, 100, 140)",
      "--wzc-color-fill-primary": "rgba(0, 130, 170, .16)",
    }))
      (card as HTMLElement).style.setProperty(token, value);
    document.body.append(exports);
  });
  await expect(page.locator(".stage-stack-tabs .tab")).toHaveCount(4);
  await expect(page.locator("wzc-exports .case-tabs .tab")).toHaveCount(2);
}

test("shared tabs keep typography, hover and distinct strip alignments", async ({
  page,
}, testInfo) => {
  await installNavigation(page);
  const tabs = page.locator(
    ".stage-stack-tabs .tab, wzc-exports .case-tabs .tab",
  );
  const typography = await tabs.evaluateAll((elements) =>
    elements.map((element) => {
      const style = getComputedStyle(element);
      return { size: style.fontSize, weight: style.fontWeight };
    }),
  );
  expect(typography).toHaveLength(6);
  expect(
    typography.every(({ size, weight }) => size === "16px" && weight === "600"),
  ).toBe(true);
  const recordingTabs = page.locator(".stage-stack-tabs .tab");
  const widths = await recordingTabs.evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect().width),
  );
  expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
  const exportStrip = page.locator("wzc-exports .case-tabs");
  expect((await exportStrip.boundingBox())!.width).toBeLessThan(400);
  await recordingTabs.nth(1).hover();
  const recordingHover = await recordingTabs
    .nth(1)
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.locator("wzc-exports .tab").nth(1).hover();
  expect(
    await page
      .locator("wzc-exports .tab")
      .nth(1)
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe(recordingHover);
  expect(recordingHover).not.toBe("rgba(0, 0, 0, 0)");
  await page.screenshot({ path: testInfo.outputPath("shared-tabs.png") });
});

test("day pills use the navigation container threshold and preserve accessible intents", async ({
  page,
}, testInfo) => {
  await installNavigation(page);
  const navigation = page.locator("wzc-recording-navigation");
  const previous = navigation.getByRole("button", {
    name: /Show previous recordings day/,
  });
  const next = navigation.getByRole("button", {
    name: /Show next recordings day/,
  });
  await expect(previous.locator(".day-label")).toHaveText("Prev");
  await expect(next.locator(".day-label")).toHaveText("Next");
  await expect(previous.locator(".day-label")).toBeVisible();
  for (const width of [601, 600, 320]) {
    await navigation.evaluate((element, width) => {
      (element as HTMLElement).style.inlineSize = `${width}px`;
    }, width);
    if (width > 600) await expect(previous.locator(".day-label")).toBeVisible();
    else await expect(previous.locator(".day-label")).toBeHidden();
    for (const button of [previous, next]) {
      const bounds = (await button.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      const visual = (await button.locator(".day-content").boundingBox())!;
      expect(visual.height).toBe(32);
      expect(visual.height).toBeLessThan(bounds.height);
      if (width <= 600) {
        const icon = (await button.locator(".day-circle").boundingBox())!;
        expect(visual.width).toBe(32);
        expect(
          Math.abs(icon.x + icon.width / 2 - visual.x - visual.width / 2),
        ).toBeLessThan(0.1);
      }
      await expect(button.locator(".day-content")).toHaveCSS(
        "background-color",
        "rgb(0, 130, 170)",
      );
      await expect(button.locator(".day-content")).toHaveCSS(
        "color",
        "rgb(255, 255, 255)",
      );
    }
  }
  await previous.click();
  await next.focus();
  await page.keyboard.press("Enter");
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { navigationIntents: unknown[] })
          .navigationIntents,
    ),
  ).toEqual([
    { kind: "day", direction: -1 },
    { kind: "day", direction: 1 },
  ]);
  await page.screenshot({
    path: testInfo.outputPath("recording-day-compact.png"),
  });
});
