import { expect, test } from "@playwright/test";

for (const scenario of [
  { platform: "iphone", width: 844, height: 390, inset: 20 },
  { platform: "iphone", width: 667, height: 375, inset: 0 },
  { platform: "android", width: 915, height: 412, inset: 28 },
  { platform: "android", width: 740, height: 360, inset: 0 },
] as const) {
  test(`bounded Companion landscape on ${scenario.platform} ${scenario.width}x${scenario.height}`, async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({
      width: scenario.height,
      height: scenario.width,
    });
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        get: () =>
          platform === "iphone"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 15; Mobile) Home Assistant/2026.9",
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        get: () => ({
          mobile: true,
          platform: platform === "android" ? "Android" : "iOS",
        }),
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        get: () => 5,
      });
    }, scenario.platform);
    await page.goto("/");
    await page.waitForFunction(
      () => !!customElements.get("camera-optics-card"),
    );
    const card = page.locator("camera-optics-card");
    await card.evaluate((element, inset) => {
      const host = element as HTMLElement & {
        setConfig(value: unknown): void;
        hass: unknown;
      };
      host.style.setProperty("--safe-area-inset-left", `${inset}px`);
      host.style.setProperty("--safe-area-inset-right", "0px");
      host.style.setProperty("--safe-area-inset-bottom", "12px");
      host.setConfig({
        type: "custom:camera-optics-card",
        cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
        camera_rounded_corners_phone: false,
        camera_shadows_phone: false,
      });
      host.hass = {
        states: {},
        connection: { subscribeMessage: async () => () => undefined },
        hassUrl: (path: string) => path,
        callService: async () => undefined,
        callWS: async ({ type }: { type: string }) => {
          const now = Math.floor(Date.now() / 1000);
          if (type === "camera_optics/reviews/list")
            return {
              items: Array.from({ length: 12 }, (_, index) => ({
                id: `review-${index}`,
                camera: "front",
                classification: "detection",
                start_time: now - 600 - index * 60,
                end_time: now - 570 - index * 60,
                media_start_time: now - 600 - index * 60,
                media_end_time: now - 570 - index * 60,
                labels: ["person"],
                sub_labels: [],
                zones: [],
                reviewed: false,
                revision: "1",
                related_event_ids: [],
                playback_sources: [],
                preferred_transport: "file",
                thumbnail_url: null,
                snapshot_url: null,
                preview_url: null,
                clip_url: null,
              })),
            };
          if (type === "camera_optics/recordings/list") {
            const midnight = new Date();
            midnight.setUTCHours(0, 0, 0, 0);
            const base = midnight.getTime() / 1000;
            return {
              days: [midnight.toISOString().slice(0, 10)],
              hours: Array.from({ length: 8 }, (_, index) => ({
                id: `hour-${index}`,
                camera: "front",
                duration: 3600,
                start_time: base + index * 3600,
                end_time: base + (index + 1) * 3600,
                timeline_start_time: base + index * 3600,
                timeline_end_time: base + (index + 1) * 3600,
                selection_start_time: base + index * 3600,
                selection_end_time: base + (index + 1) * 3600,
                selection_spans: [],
                spans: [],
                markers: [],
                playback_sources: [],
                preferred_transport: "file",
                revision: "1",
                download_url: "/fixture.mp4",
              })),
            };
          }
          if (type === "camera_optics/exports/list")
            return {
              items: Array.from({ length: 8 }, (_, index) => ({
                id: `export-${index}`,
                camera: "front",
                entity_id: "camera.front",
                name: `Export ${index}`,
                created_time: now - index * 60,
                case_id: null,
                case_scope_id: null,
                in_progress: false,
                provider_name: "Test",
                revision: "1",
                thumbnail_path: null,
                video_path: "/fixture.mp4",
                download_path: "/fixture.mp4",
              })),
            };
          return {
            ready: false,
            items: [],
            scopes: [],
            dates: [],
            sources: [],
          };
        },
      };
    }, scenario.inset);
    const stage = card.locator(".stage-grid");
    const camera = card.locator("wzc-camera");
    await expect(stage).toHaveAttribute("data-stage-presentation", "compact");
    await expect(camera.locator(".camera-carousel")).toHaveClass(
      /square-camera-corners/,
    );
    await camera.evaluate(async (element) => {
      const path = "/src/core/constants.ts";
      const { CAMERA_STAGE_SIZE_CHANGE_EVENT } = await import(path);
      element.dispatchEvent(
        new CustomEvent(CAMERA_STAGE_SIZE_CHANGE_EVENT, {
          bubbles: true,
          composed: true,
          detail: { heightRatio: 1, resized: true },
        }),
      );
      Object.assign(window, {
        landscapeIdentity: {
          camera: element,
          view: element.shadowRoot?.querySelector(".camera-view"),
          navigation: (element.getRootNode() as ShadowRoot).querySelector(
            "wzc-camera-navigation",
          ),
          left: element.closest('[data-layout-node$="default-camera-surface"]'),
          right: (element.getRootNode() as ShadowRoot).querySelector(
            '[data-layout-node$="default-activity-surface"]',
          ),
        },
      });
    });
    await expect(camera).toHaveCSS("aspect-ratio", "1 / 1");
    await page.setViewportSize({
      width: scenario.width,
      height: scenario.height,
    });
    await expect(stage).toHaveAttribute(
      "data-stage-presentation",
      "wide-short",
    );
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    await expect(camera).toHaveAttribute("stage-constrained", "");
    await expect(camera.locator(".camera-carousel")).not.toHaveClass(
      /square-camera-corners|camera-shadow-none/,
    );
    await expect(
      camera.locator(".stage-resize-handle").first(),
    ).not.toBeVisible();
    const metrics = () =>
      stage.evaluate((element) => {
        const left = element.querySelector<HTMLElement>(
          '[data-layout-node$="default-camera-surface"]',
        )!;
        const right = element.querySelector<HTMLElement>(
          '[data-layout-node$="default-activity-surface"]',
        )!;
        const nav = element.querySelector<HTMLElement>(
          "wzc-camera-navigation",
        )!;
        const video = element.querySelector<HTMLElement>("wzc-camera")!;
        const a = left.getBoundingClientRect(),
          b = right.getBoundingClientRect();
        const n = nav.getBoundingClientRect(),
          v = video.getBoundingClientRect();
        const shell = element.parentElement!.getBoundingClientRect();
        const gap = parseFloat(getComputedStyle(element).gap);
        const wanted = ((shell.height - n.height - gap) * 16) / 9;
        const cap = shell.width - Math.min(shell.width / 2, 288) - gap;
        const carousel = video.shadowRoot!.querySelector(".camera-carousel")!;
        return {
          top: a.top,
          otherTop: b.top,
          height: a.height,
          otherHeight: b.height,
          bottom: a.bottom,
          otherBottom: b.bottom,
          shellHeight: shell.height,
          expectedWidth: Math.min(wanted, cap),
          width: a.width,
          activityWidth: b.width,
          gap: b.left - a.right,
          videoInside: v.top >= a.top - 1 && v.bottom <= n.top - gap + 1,
          navBottom: n.bottom,
          shadow: getComputedStyle(carousel).boxShadow,
          radius: parseFloat(getComputedStyle(carousel).borderTopLeftRadius),
          overflow: element.scrollWidth - element.clientWidth,
          listUnderlap: parseFloat(
            getComputedStyle(element).getPropertyValue(
              "--wzc-media-safe-area-underlap",
            ),
          ),
        };
      });
    await expect
      .poll(async () => {
        const m = await metrics();
        return Math.abs(m.height - m.otherHeight);
      })
      .toBeLessThanOrEqual(1);
    for (const name of ["Reviews", "Recordings", "Exports"]) {
      await card.getByRole("button", { name, exact: true }).click();
      const module = card.locator(
        name === "Reviews"
          ? "wzc-reviews"
          : name === "Recordings"
            ? "wzc-recordings"
            : "wzc-exports",
      );
      const scroller = module.locator(".scroller");
      await expect(module.locator(".tile").first()).toBeVisible();
      await scroller.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      const last = module.locator(".tile").last();
      await expect(last).toBeVisible();
      const lastBox = (await last.boundingBox())!;
      const scrollBox = (await scroller.boundingBox())!;
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(
        scrollBox.y + scrollBox.height + 1,
      );
      const m = await metrics();
      expect(m.top).toBeGreaterThanOrEqual(16);
      expect(m.top).toBeCloseTo(m.otherTop, 0);
      expect(m.height).toBeCloseTo(m.shellHeight, 0);
      expect(m.bottom).toBeCloseTo(m.otherBottom, 0);
      expect(m.bottom).toBeLessThanOrEqual(scenario.height - 12);
      expect(m.navBottom).toBeCloseTo(m.bottom, 0);
      expect(m.videoInside).toBe(true);
      expect(m.width).toBeCloseTo(m.expectedWidth, 0);
      expect(m.gap).toBeCloseTo(16, 0);
      expect(m.activityWidth).toBeGreaterThanOrEqual(287);
      expect(m.radius).toBeGreaterThan(0);
      expect(m.shadow).not.toBe("none");
      expect(m.overflow).toBeLessThanOrEqual(1);
      expect(m.listUnderlap).toBe(0);
    }
    expect(
      await camera.evaluate((element) => {
        const saved = (
          window as unknown as {
            landscapeIdentity: {
              camera: Element;
              view: Element;
              navigation: Element;
              left: Element;
              right: Element;
            };
          }
        ).landscapeIdentity;
        return (
          element === saved.camera &&
          element.shadowRoot?.querySelector(".camera-view") === saved.view &&
          (element.getRootNode() as ShadowRoot).querySelector(
            "wzc-camera-navigation",
          ) === saved.navigation &&
          element.closest('[data-layout-node$="default-camera-surface"]') ===
            saved.left &&
          (element.getRootNode() as ShadowRoot).querySelector(
            '[data-layout-node$="default-activity-surface"]',
          ) === saved.right
        );
      }),
    ).toBe(true);
    if (browserName === "chromium")
      await page.screenshot({
        path: `/tmp/dev164-${scenario.platform}-${scenario.width}.png`,
      });
    await page.setViewportSize({
      width: scenario.height,
      height: scenario.width,
    });
    await expect(stage).toHaveAttribute("data-stage-presentation", "compact");
    await expect(camera).not.toHaveAttribute("stage-constrained", "");
    await expect(camera).toHaveCSS("aspect-ratio", "1 / 1");
    await expect(camera.locator(".camera-carousel")).toHaveClass(
      /square-camera-corners/,
    );
    await expect(camera.locator(".camera-carousel")).toHaveClass(
      /camera-shadow-none/,
    );
  });
}
