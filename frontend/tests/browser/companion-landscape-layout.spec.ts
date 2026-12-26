import { expect, test, type Locator, type Page } from "@playwright/test";

const pageErrors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(({ page }) => {
  expect(pageErrors.get(page)).toEqual([]);
});

async function configureCard(card: Locator, inset = 0) {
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
            items: Array.from({ length: 50 }, (_, index) => ({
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
  }, inset);
}

async function mockCompanion(page: Page, platform: "iphone" | "android") {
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
  }, platform);
}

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
    await mockCompanion(page, scenario.platform);
    await page.goto("/");
    await page.waitForFunction(
      () => !!customElements.get("camera-optics-card"),
    );
    const card = page.locator("camera-optics-card");
    await configureCard(card, scenario.inset);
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
          navigationHeight: n.height,
          cameraHeight: v.height,
          cameraRatio: v.width / v.height,
          carouselRatio:
            carousel.getBoundingClientRect().width /
            carousel.getBoundingClientRect().height,
          viewRatio:
            video
              .shadowRoot!.querySelector(".camera-view")!
              .getBoundingClientRect().width /
            video
              .shadowRoot!.querySelector(".camera-view")!
              .getBoundingClientRect().height,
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
            ? "wzc-recording-hourly"
            : "wzc-exports",
      );
      const scroller = module.locator(".scroller");
      await expect(module.locator(".tile").first()).toBeVisible();
      if (name === "Reviews")
        await expect(module.locator(".list")).toHaveClass(/virtualized/);
      await scroller.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      const last =
        name === "Reviews"
          ? module.locator('[data-activity-id="review-49"]')
          : module.locator(".tile").last();
      await expect(last).toBeVisible();
      const lastBox = (await last.boundingBox())!;
      const scrollBox = (await scroller.boundingBox())!;
      expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(
        scrollBox.y + scrollBox.height + 1,
      );
      const m = await metrics();
      expect(m.top).toBeGreaterThanOrEqual(16);
      expect(m.top).toBeCloseTo(m.otherTop, 0);
      expect(m.cameraRatio).toBeCloseTo(16 / 9, 3);
      expect(m.carouselRatio).toBeCloseTo(16 / 9, 3);
      expect(m.viewRatio).toBeCloseTo(16 / 9, 3);
      expect(m.height).toBeCloseTo(
        m.cameraHeight + m.navigationHeight + m.gap,
        0,
      );
      expect(m.height).toBeLessThanOrEqual(m.shellHeight + 1);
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
        path: `/tmp/dev165-${scenario.platform}-${scenario.width}.png`,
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

for (const platform of ["iphone", "android"] as const) {
  test(`settles ${platform} rotation without early promotion or stale commits`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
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
      const nativeMatch = window.matchMedia.bind(window);
      const orientation = nativeMatch("(orientation: portrait)");
      let forced: boolean | undefined;
      Object.defineProperty(orientation, "matches", {
        get: () => forced ?? nativeMatch("(orientation: portrait)").matches,
      });
      window.matchMedia = (query) =>
        query === "(orientation: portrait)" ? orientation : nativeMatch(query);
      Object.assign(window, {
        setTestOrientation: (portrait: boolean) => {
          forced = portrait;
          const event = new Event("change");
          Object.defineProperty(event, "matches", { value: portrait });
          orientation.dispatchEvent(event);
        },
      });
    }, platform);
    await page.goto("/");
    await page.waitForFunction(
      () => !!customElements.get("camera-optics-card"),
    );
    const card = page.locator("camera-optics-card");
    await configureCard(card, 20);
    const stage = card.locator(".stage-grid");
    const dialog = card.locator(".companion-stage-dialog");
    await expect(stage).toHaveAttribute("data-stage-variant", "phone");
    await card
      .locator("wzc-camera-navigation")
      .getByRole("tab", { name: "Back", exact: true })
      .click();
    await expect(card.locator("wzc-camera .camera-carousel")).not.toHaveClass(
      /camera-carousel-transitioning/,
    );
    const orient = (portrait: boolean) =>
      page.evaluate((value) => {
        (
          window as unknown as { setTestOrientation(value: boolean): void }
        ).setTestOrientation(value);
      }, portrait);
    // Native orientation can arrive before the viewport dimensions change.
    await orient(false);
    await page.waitForTimeout(150);
    await expect(stage).toHaveAttribute("data-stage-variant", "phone");
    await expect(card).not.toHaveClass(/companion-landscape-immersive/);
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(
      false,
    );
    await expect(card.locator(".companion-rotation-cover")).toHaveCount(0);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(stage).toHaveAttribute("data-stage-variant", "default");
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(
      true,
    );
    const camera = (await card.locator("wzc-camera").boundingBox())!;
    expect(camera.width / camera.height).toBeCloseTo(16 / 9, 3);
    await page.evaluate(() => {
      const viewport = window.visualViewport!;
      const lag = { width: 844, height: 390 };
      Object.defineProperty(viewport, "width", {
        configurable: true,
        get: () => lag.width,
      });
      Object.defineProperty(viewport, "height", {
        configurable: true,
        get: () => lag.height,
      });
      const frames: Array<{
        profile?: string;
        portrait: boolean;
        modal: boolean;
        ready: boolean;
        height: number;
        tileHeight: number;
        overlap: boolean;
        camera: string;
        alignment: number;
      }> = [];
      let running = true;
      const sample = () => {
        const host = document.querySelector("camera-optics-card")!;
        const stage =
          host.shadowRoot?.querySelector<HTMLElement>(".stage-grid");
        const list = host.shadowRoot
          ?.querySelector("wzc-reviews")
          ?.shadowRoot?.querySelector("wzc-activity-list")?.shadowRoot;
        const scroll = list?.querySelector<HTMLElement>(".scroller");
        const tiles = [
          ...(list?.querySelectorAll<HTMLElement>(".tile") ?? []),
        ].map((tile) => tile.getBoundingClientRect());
        const cameraRoot =
          host.shadowRoot?.querySelector("wzc-camera")?.shadowRoot;
        const active = cameraRoot?.querySelector<HTMLElement>(
          '.swiper-slide[aria-hidden="false"]',
        );
        const activeView = active?.querySelector(".camera-view") as
          (HTMLElement & { entityId?: string }) | null;
        const cameraBounds = cameraRoot
          ?.querySelector(".camera-carousel")
          ?.getBoundingClientRect();
        if (stage && scroll && tiles.length)
          frames.push({
            profile: stage.dataset.stagePresentation,
            portrait: innerWidth <= innerHeight,
            modal: host
              .shadowRoot!.querySelector(".companion-stage-dialog")!
              .matches(":modal"),
            ready: !host.classList.contains("companion-rotation-settling"),
            height: scroll.getBoundingClientRect().height,
            tileHeight: tiles[0].height,
            overlap: tiles
              .slice(1)
              .some((box, index) => box.top < tiles[index].bottom - 1),
            camera: activeView?.entityId ?? "",
            alignment:
              active && cameraBounds
                ? Math.abs(
                    active.getBoundingClientRect().left - cameraBounds.left,
                  )
                : Infinity,
          });
        if (running) requestAnimationFrame(() => setTimeout(sample, 0));
      };
      Object.assign(window, {
        rotationFrames: frames,
        setLagViewport: (height: number) => {
          lag.width = 390;
          lag.height = height;
          viewport.dispatchEvent(new Event("resize"));
        },
        stopRotationFrames: () => {
          running = false;
          delete (viewport as unknown as Record<string, unknown>).width;
          delete (viewport as unknown as Record<string, unknown>).height;
          viewport.dispatchEvent(new Event("resize"));
        },
      });
      requestAnimationFrame(() => setTimeout(sample, 0));
    });
    await orient(true);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const height of [500, 650, 844]) {
      await page.evaluate(
        (height) =>
          (
            window as unknown as { setLagViewport(height: number): void }
          ).setLagViewport(height),
        height,
      );
      await page.waitForTimeout(80);
      // Portrait is visible while the native visual viewport catches up.
      await expect(stage).toHaveAttribute("data-stage-variant", "phone");
      expect(
        await dialog.evaluate((element) => element.matches(":modal")),
      ).toBe(false);
    }
    await expect(stage).toHaveAttribute("data-stage-variant", "phone");
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    const portraitFrames = await page.evaluate(async () => {
      for (let frame = 0; frame < 10; frame++)
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve()),
        );
      const win = window as unknown as {
        rotationFrames: Array<{
          profile?: string;
          portrait: boolean;
          modal: boolean;
          ready: boolean;
          height: number;
          tileHeight: number;
          overlap: boolean;
          camera: string;
          alignment: number;
        }>;
        stopRotationFrames(): void;
      };
      win.stopRotationFrames();
      const visiblePortrait = win.rotationFrames.filter(
        (frame) => frame.portrait,
      );
      if (
        visiblePortrait.some(
          (frame) => frame.profile !== "compact" || frame.modal,
        )
      )
        throw new Error(
          `Stale landscape painted in portrait: ${JSON.stringify(visiblePortrait)}`,
        );
      return visiblePortrait;
    });
    expect(portraitFrames.length).toBeGreaterThanOrEqual(6);
    expect(
      portraitFrames.every((frame) => !frame.overlap),
      JSON.stringify(portraitFrames),
    ).toBe(true);
    expect(
      portraitFrames.every((frame) => frame.camera === "camera.back"),
    ).toBe(true);
    expect(
      portraitFrames.every((frame) => frame.alignment <= 1),
      JSON.stringify(portraitFrames),
    ).toBe(true);
    expect(
      Math.max(...portraitFrames.map((frame) => frame.height)) -
        Math.min(...portraitFrames.map((frame) => frame.height)),
    ).toBeLessThanOrEqual(1);
    expect(
      Math.max(...portraitFrames.map((frame) => frame.tileHeight)) -
        Math.min(...portraitFrames.map((frame) => frame.tileHeight)),
    ).toBeLessThanOrEqual(1);
    await orient(false);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(stage).toHaveAttribute("data-stage-variant", "default");
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    // A retained card must settle a fresh viewport when HA reattaches it.
    await card.evaluate((element) => {
      Object.assign(window, { detachedRotationCard: element });
      element.remove();
    });
    await page.evaluate(() => {
      const element = (
        window as unknown as { detachedRotationCard: HTMLElement }
      ).detachedRotationCard;
      if (
        element
          .shadowRoot!.querySelector(".companion-stage-dialog")!
          .matches(":modal")
      )
        throw new Error("Detached Stage must leave the top layer.");
      document.body.append(element);
    });
    await expect(card).toHaveClass(/companion-landscape-immersive/);
    await expect(card).not.toHaveClass(/companion-rotation-settling/);
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(
      true,
    );
    // Supersede pending work twice before the viewport completes its turn.
    await orient(true);
    await orient(false);
    await orient(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(stage).toHaveAttribute("data-stage-variant", "phone");
    await page.waitForTimeout(400);
    await expect(card).not.toHaveClass(
      /companion-landscape-immersive|companion-rotation-settling/,
    );
    expect(await dialog.evaluate((element) => element.matches(":modal"))).toBe(
      false,
    );
    await expect(card.locator(".companion-rotation-cover")).toHaveCount(0);
  });
}

for (const platform of ["iphone", "android"] as const) {
  test(`Companion layout button switches both ways on ${platform}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockCompanion(page, platform);
    await page.goto("/");
    await page.waitForFunction(
      () => !!customElements.get("camera-optics-card"),
    );
    const card = page.locator("camera-optics-card");
    await configureCard(card);
    const stage = card.locator(".stage-grid");
    const toggle = card.getByRole("button", { name: "Landscape layout" });
    const dialog = card.locator(".companion-stage-dialog");
    await expect(stage).toHaveAttribute("data-stage-presentation", "compact");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const camera = await card.locator("wzc-camera").elementHandle();

    await toggle.click();
    await expect(stage).toHaveAttribute(
      "data-stage-presentation",
      "wide-short",
    );
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    const cameraColumn = stage.locator(
      '[data-layout-node$="default-camera-surface"]',
    );
    const activityColumn = stage.locator(
      '[data-layout-node$="default-activity-surface"]',
    );
    const bounds = (await cameraColumn.boundingBox())!;
    const activity = (await activityColumn.boundingBox())!;
    expect(activity.x).toBeGreaterThanOrEqual(bounds.x + bounds.width - 1);
    expect(activity.y).toBeCloseTo(bounds.y, 0);
    await expect
      .poll(() => camera!.evaluate((element) => element.isConnected))
      .toBe(true);

    await toggle.click();
    await expect(stage).toHaveAttribute("data-stage-presentation", "compact");
    await expect(dialog).not.toHaveAttribute("aria-modal", "true");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");

    await page.setViewportSize({ width: 844, height: 390 });
    await expect(stage).toHaveAttribute(
      "data-stage-presentation",
      "wide-short",
    );
    await toggle.click();
    await expect(stage).toHaveAttribute("data-stage-presentation", "compact");
    await toggle.click();
    await expect(stage).toHaveAttribute(
      "data-stage-presentation",
      "wide-short",
    );
  });
}
