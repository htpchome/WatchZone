import { expect, test } from "@playwright/test";

for (const platform of ["iOS", "Android"]) {
  test(`${platform} landscape sheets keep safe content, leading close and keyboard access`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 844, height: 390 });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
    }, platform);
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async () => {
      const paths = [
        "/src/stage/activity/index.ts",
        "/src/stage/export-filter.ts",
        "/src/stage/camera-presentation/suspend-dialog.ts",
        "/src/stage/activity/review-collection/review-analysis-dialog.ts",
        "/src/stage/activity/review-collection/review-tracking-dialog.ts",
      ];
      await Promise.all(paths.map((path) => import(path)));
      const tokenPath = "/src/styles/theme-tokens.ts";
      const { themeTokens } = await import(tokenPath);
      const host = document.createElement("div");
      host.id = "sheet-fixture";
      const root = host.attachShadow({ mode: "open" });
      const styles = document.createElement("style");
      styles.textContent =
        themeTokens.cssText +
        ":host{--safe-area-inset-left:48px;--safe-area-inset-right:32px;--safe-area-inset-top:0px;--safe-area-inset-bottom:0px;font:16px Arial;}";
      root.append(styles);
      document.body.append(host);
    });

    for (const kind of [
      "calendar",
      "activity-filter",
      "export-filter",
      "suspend",
      "analysis",
      "tracking",
    ]) {
      await page.locator("#sheet-fixture").evaluate(async (host, kind) => {
        const root = host.shadowRoot!;
        for (const previous of root.querySelectorAll("[data-sheet]"))
          previous.remove();
        const tags: Record<string, string> = {
          calendar: "wzc-activity-calendar",
          "activity-filter": "wzc-activity-filter",
          "export-filter": "wzc-export-filter",
          suspend: "wzc-camera-suspend-dialog",
          analysis: "wzc-review-analysis-dialog",
          tracking: "wzc-review-tracking-dialog",
        };
        const element = document.createElement(tags[kind]!) as HTMLElement & {
          active: boolean;
          analysis: unknown;
          model: unknown;
          updateComplete: Promise<boolean>;
        };
        element.dataset.sheet = kind;
        if (kind === "suspend") element.active = true;
        if (kind === "analysis")
          element.analysis = {
            concerns: [],
            title: "Activity",
            description: "A person entered the camera view. ".repeat(30),
          };
        if (kind === "tracking")
          element.model = {
            cameraBadgeLabel: "Front",
            classification: "alert",
            endTime: 20,
            failed: false,
            loading: false,
            objectLabels: ["person"],
            startTime: 10,
            typeBadge: { label: "Alert", variant: "alert" },
            details: {
              review_id: "review",
              objects: [
                {
                  id: "person",
                  label: "person",
                  sub_label: null,
                  start_time: 10,
                  end_time: 20,
                  events: Array.from({ length: 12 }, (_, index) => ({
                    kind: "entered_zone",
                    timestamp: 10 + index,
                    zones: ["on_front_porch"],
                    score: 0.9,
                    area: null,
                    area_percentage: null,
                    ratio: null,
                  })),
                },
              ],
            },
          };
        element.addEventListener("camera-suspend-cancel", () => {
          element.active = false;
        });
        const constantsPath = "/src/core/constants.ts";
        const constants = await import(constantsPath);
        element.addEventListener(constants.REVIEW_ANALYSIS_CLOSE_EVENT, () => {
          element.analysis = undefined;
        });
        element.addEventListener(constants.REVIEW_TRACKING_CLOSE_EVENT, () => {
          element.model = undefined;
        });
        root.append(element);
        await element.updateComplete;
        element.shadowRoot
          ?.querySelector<HTMLButtonElement>("button[aria-haspopup='dialog']")
          ?.click();
        await element.updateComplete;
      }, kind);
      const surface = page.locator(`[data-sheet='${kind}'] dialog`);
      const close = surface.locator("button.close, button.sheet-close");
      await expect(surface).toBeVisible();
      await expect
        .poll(async () => {
          const box = await surface.boundingBox();
          return box ? box.y + box.height : 0;
        })
        .toBeCloseTo(390, 0);
      await expect
        .poll(() => surface.evaluate((element) => element.matches(":focus")))
        .toBe(true);
      await expect(close).not.toBeFocused();
      const rect = (await surface.boundingBox())!;
      expect(rect.width).toBeCloseTo(844, 0);
      expect(rect.x).toBeCloseTo(0, 0);
      expect(rect.y).toBeGreaterThanOrEqual(31);
      const closeRect = (await close.boundingBox())!;
      expect(closeRect.x).toBeGreaterThanOrEqual(48);
      expect(closeRect.x).toBeLessThan(84);
      const handle = surface.locator(".wzc-bottom-sheet-handle");
      const handleRect = (await handle.boundingBox())!;
      expect(handleRect.height).toBeCloseTo(44, 2);
      expect(handleRect.y + handleRect.height / 2).toBeGreaterThanOrEqual(50);
      if (kind === "tracking") {
        const badges = (await surface.locator(".badges").boundingBox())!;
        expect(badges.y).toBeGreaterThanOrEqual(closeRect.y + closeRect.height);
      }
      const content = surface
        .locator(
          kind === "analysis"
            ? "section"
            : kind === "tracking"
              ? ".tracking"
              : kind === "suspend"
                ? "form"
                : kind === "calendar"
                  ? ".header"
                  : "fieldset",
        )
        .first();
      const contentRect = (await content.boundingBox())!;
      expect(contentRect.x).toBeGreaterThanOrEqual(48);
      expect(contentRect.x + contentRect.width).toBeLessThanOrEqual(844 - 32);
      await page.screenshot({ path: test.info().outputPath(`${kind}.png`) });
      await page.keyboard.press("Tab");
      await expect(close).toBeFocused();
      if (kind === "tracking") {
        const scroller = surface.locator(".tracking");
        await scroller.hover();
        await page.mouse.wheel(0, 800);
        await expect
          .poll(() => scroller.evaluate((element) => element.scrollTop))
          .toBeGreaterThan(0);
      }
      if (kind === "analysis") {
        await handle.hover();
        await page.mouse.down();
        await page.mouse.move(
          handleRect.x + handleRect.width / 2,
          handleRect.y + 220,
          { steps: 8 },
        );
        await page.mouse.up();
      } else await close.click();
      await expect(surface).toBeHidden();
    }
    expect(errors).toEqual([]);
  });
}
