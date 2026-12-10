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
      expect(visual.height).toBe(36);
      expect(visual.height).toBeLessThan(bounds.height);
      if (width <= 600) {
        const icon = (await button.locator(".day-circle").boundingBox())!;
        expect(visual.width).toBe(36);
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

async function installResponsiveNavigation(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const navigationSource = "/src/ui/recording-navigation.ts";
    const tabSource = "/src/ui/tab.styles.ts";
    await import(navigationSource);
    const { tabStyles } = await import(tabSource);
    const host = document.createElement("section");
    host.id = "responsive-navigation-fixture";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `${tabStyles.cssText}
      :host { display:block; --wzc-font-family:Arial,sans-serif; --wzc-font-size-medium:1rem; --wzc-font-size-small:.75rem; --wzc-font-weight-semibold:600; --wzc-color-text-1:black; --wzc-color-text-2:#555; --wzc-color-primary:blue; --wzc-color-text-reversed:white; --wzc-color-primary-dark:navy; --wzc-radius-pill:999px; }
      .fixture-tabs { display:flex; width:100%; min-width:0; overflow-x:auto; margin:0; padding:0; gap:0; }
      .fixture-tabs > .tab { flex:1 0 0; min-inline-size:max-content; }
    `;
    const navigation = document.createElement(
      "wzc-recording-navigation",
    ) as HTMLElement & {
      withNavigation: boolean;
      dateLabel: string;
      previousDate: string;
      nextDate: string;
    };
    navigation.withNavigation = true;
    navigation.dateLabel = "Wednesday, December 9";
    navigation.previousDate = "2026-12-08";
    navigation.nextDate = "2026-12-10";
    navigation.style.inlineSize = "900px";
    const tabs = document.createElement("nav");
    tabs.className = "fixture-tabs";
    tabs.slot = "navigation";
    tabs.setAttribute("role", "tablist");
    for (const label of ["Hourly", "Timeline", "Details", "Events"]) {
      const button = document.createElement("button");
      button.className = "tab";
      button.setAttribute("role", "tab");
      button.textContent = label;
      tabs.append(button);
    }
    navigation.append(tabs);
    root.append(style, navigation);
    document.body.append(host);
  });
  return page.locator(
    "#responsive-navigation-fixture wzc-recording-navigation",
  );
}

async function navigationWidth(
  header: ReturnType<Page["locator"]>,
  width: number,
) {
  await header.evaluate(async (element, width) => {
    (element as HTMLElement).style.inlineSize = `${width}px`;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  }, width);
}

test("recording day arrows compact on one row before wrapping at the actual tab minimum", async ({
  page,
}) => {
  const header = await installResponsiveNavigation(page);
  const row = header.locator(".row"),
    previous = header.locator(".previous"),
    next = header.locator(".next"),
    tabs = header.getByRole("tablist");
  await navigationWidth(header, 900);
  await expect(previous.locator(".day-label")).toBeVisible();
  await expect(row).not.toHaveClass(/wrapped/);
  const sameLine = async () => {
    const [a, b, c] = await Promise.all([
      previous.boundingBox(),
      tabs.boundingBox(),
      next.boundingBox(),
    ]);
    expect(Math.abs(a!.y + a!.height / 2 - b!.y - b!.height / 2)).toBeLessThan(
      1,
    );
    expect(Math.abs(c!.y + c!.height / 2 - b!.y - b!.height / 2)).toBeLessThan(
      1,
    );
    expect(b!.x - a!.x - a!.width).toBeGreaterThanOrEqual(7.99);
    expect(c!.x - b!.x - b!.width).toBeGreaterThanOrEqual(7.99);
  };
  await sameLine();
  await navigationWidth(header, 600);
  await expect(previous.locator(".day-label")).toBeHidden();
  await expect(row).not.toHaveClass(/wrapped/);
  await sameLine();
  let narrow = 200,
    wide = 600;
  while (wide - narrow > 1) {
    const width = Math.floor((narrow + wide) / 2);
    await navigationWidth(header, width);
    if (await row.evaluate((element) => element.classList.contains("wrapped")))
      narrow = width;
    else wide = width;
  }
  await navigationWidth(header, wide);
  await expect(row).not.toHaveClass(/wrapped/);
  await sameLine();
  for (const button of await tabs.getByRole("tab").all()) {
    expect(
      await button.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
  await navigationWidth(header, narrow);
  await expect(row).toHaveClass(/wrapped/);
  await expect(previous.locator(".day-label")).toBeHidden();
  const [tabBox, arrowBox, dateBox] = await Promise.all([
    tabs.boundingBox(),
    previous.boundingBox(),
    header.locator(".date").boundingBox(),
  ]);
  expect(arrowBox!.y).toBeGreaterThanOrEqual(tabBox!.y + tabBox!.height - 1);
  expect(
    Math.abs(
      dateBox!.y + dateBox!.height / 2 - arrowBox!.y - arrowBox!.height / 2,
    ),
  ).toBeLessThan(1);
});

test("recording header remeasures translated labels, font size and reconnection", async ({
  page,
}) => {
  const header = await installResponsiveNavigation(page);
  await navigationWidth(header, 900);
  await expect(header.locator(".row")).not.toHaveClass(/wrapped/);
  await header
    .getByRole("tab")
    .nth(1)
    .evaluate((element) => {
      element.textContent = "Chronologische Aufzeichnungen der Kamera";
    });
  let iconOnlyWidth: number | undefined;
  for (let width = 900; width > 600; width -= 8) {
    await navigationWidth(header, width);
    const classes = await header.locator(".row").getAttribute("class");
    if (classes?.includes("icons-only") && !classes.includes("wrapped")) {
      iconOnlyWidth = width;
      break;
    }
  }
  expect(iconOnlyWidth).toBeGreaterThan(600);
  await expect(header.locator(".day-label").first()).toBeHidden();
  await expect(header.locator(".row")).not.toHaveClass(/wrapped/);
  await header.evaluate((element) => {
    element.style.setProperty("--wzc-font-size-medium", "24px");
  });
  await expect(header.locator(".row")).toHaveClass(/wrapped/);
  await header.evaluate((element) => {
    element.remove();
    document
      .querySelector("#responsive-navigation-fixture")!
      .shadowRoot!.append(element);
  });
  await navigationWidth(header, 1200);
  await expect(header.locator(".row")).not.toHaveClass(/wrapped/);
  await expect(header.locator(".day-label").first()).toBeVisible();
});

test.describe("touch recording header", () => {
  test.use({ hasTouch: true });
  test("day pills and interaction targets retain their fixed minimums at a 14px root", async ({
    page,
  }) => {
    const header = await installResponsiveNavigation(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "14px";
    });
    for (const width of [900, 600, 300]) {
      await navigationWidth(header, width);
      for (const button of await header.locator(".day").all()) {
        const target = (await button.boundingBox())!,
          pill = (await button.locator(".day-content").boundingBox())!;
        expect(target.width).toBeGreaterThanOrEqual(44);
        expect(target.height).toBeGreaterThanOrEqual(44);
        expect(pill.height).toBeGreaterThanOrEqual(36);
        expect(pill.width).toBeGreaterThanOrEqual(36);
      }
    }
  });
});
