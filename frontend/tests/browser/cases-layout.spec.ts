import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const caseName = "Case with a long descriptive title and additional context";
const exportName =
  "Doorbell " + "recording-with-a-long-unbroken-export-name".repeat(4);
const exportVideo = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

async function installLibrary(
  page: Page,
  options: {
    companion?: boolean;
    exportName?: string;
    exportsCount?: number;
    casesCount?: number;
  } = {},
): Promise<void> {
  if (options.companion) {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", {
        configurable: true,
        value:
          "Mozilla/5.0 (Linux; Android 15) Home Assistant/2026.9 Mobile/HomeAssistant",
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform: "Android" },
      });
      (window as unknown as { externalAppV2: object }).externalAppV2 = {};
    });
  }
  await page.route("**/case-layout-thumbnail.svg*", (route) =>
    route.fulfill({
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#567"/></svg>',
      contentType: "image/svg+xml",
    }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate(
    (element, names) => {
      const card = element as HTMLElement & {
        hass: unknown;
        setConfig(config: unknown): void;
      };
      const cases = [
        {
          id: "case-1",
          name: names.caseName,
          description:
            "Context notes that wrap cleanly on a narrow phone without hiding actions.",
          created_time: 1796186400,
          updated_time: 1796186400,
          scope_id: "frigate:house",
          scope_name: "House Frigate",
          entity_id: "camera.driveway",
          download_path: "/case.zip",
        },
        {
          id: "case-1",
          name: "Independent case",
          description: "Another server",
          created_time: 1796186400,
          updated_time: 1796186400,
          scope_id: "frigate:other",
          scope_name: "Other Frigate",
          entity_id: "camera.backyard",
          download_path: "/other.zip",
        },
      ];
      if (names.casesCount)
        cases.push(
          ...Array.from({ length: names.casesCount - 2 }, (_, index) => ({
            ...cases[0],
            id: `case-extra-${index}`,
            name: `Case ${index + 3}`,
          })),
        );
      const makeExport = (
        id: string,
        entity: string,
        scope: string,
        caseId: string | null,
        name: string,
      ) => ({
        id,
        entity_id: entity,
        camera: entity.replace("camera.", ""),
        name,
        case_id: caseId,
        case_scope_id: scope,
        created_time: 1794352800,
        download_path: "/case.mp4?download=true",
        in_progress: false,
        provider_name:
          scope === "frigate:house" ? "House Frigate" : "Other Frigate",
        revision: id,
        thumbnail_path: "/case-layout-thumbnail.svg",
        video_path: "/case.mp4",
      });
      let exports = [
        makeExport(
          "free",
          "camera.driveway",
          "frigate:house",
          null,
          names.exportName,
        ),
        makeExport(
          "assigned-1",
          "camera.driveway",
          "frigate:house",
          "case-1",
          "Driveway evidence",
        ),
        makeExport(
          "assigned-2",
          "camera.garage",
          "frigate:house",
          "case-1",
          "Garage evidence",
        ),
        makeExport(
          "other",
          "camera.backyard",
          "frigate:other",
          "case-1",
          "Other server evidence",
        ),
      ];
      if (names.exportsCount)
        exports.push(
          ...Array.from({ length: names.exportsCount - 1 }, (_, index) =>
            makeExport(
              `free-${index}`,
              "camera.driveway",
              "frigate:house",
              null,
              `Export ${index + 2}`,
            ),
          ),
        );
      const messages: string[] = [];
      (
        window as unknown as { caseMutationMessages: string[] }
      ).caseMutationMessages = messages;
      const config = {
        type: "custom:camera-optics-card",
        ...(names.companion ? { card_height_mode_phone: "fit_viewport" } : {}),
        view_timelapse_on_thumbnail_hover: false,
        cameras: ["driveway", "garage", "backyard"].map((name) => ({
          entity_id: `camera.${name}`,
        })),
      };
      card.setConfig(config);
      (
        window as unknown as { setTileAppearance(enabled: boolean): void }
      ).setTileAppearance = (enabled) =>
        card.setConfig({
          ...config,
          event_rounded_corners: enabled,
          event_shadows: enabled,
          event_rounded_corners_phone: enabled,
          event_shadows_phone: enabled,
        });
      card.hass = {
        config: { time_zone: "UTC" },
        locale: { language: "en", time_zone: "server" },
        states: Object.fromEntries(
          ["driveway", "garage", "backyard"].map((name) => [
            `camera.${name}`,
            {
              entity_id: `camera.${name}`,
              state: "streaming",
              attributes: { friendly_name: name },
            },
          ]),
        ),
        connection: { subscribeMessage: async () => () => undefined },
        hassUrl: (path: string) => path,
        callService: async () => undefined,
        callWS: async (message: {
          type: string;
          entity_id?: string;
          case_id?: string;
          name?: string;
          description?: string;
        }) => {
          if (message.type === "camera_optics/live/camera/ready")
            return { ready: false };
          if (message.type === "camera_optics/reviews/dates")
            return { dates: [] };
          if (message.type === "camera_optics/events/list")
            return { items: [] };
          if (message.type === "camera_optics/reviews/list") {
            const now = Date.now() / 1000;
            return {
              items: [
                {
                  id: "review",
                  camera: "driveway",
                  classification: "alert",
                  start_time: now - 10,
                  end_time: now,
                  analysis_description: null,
                  analysis_concerns: [],
                  analysis_score: null,
                  analysis_title: null,
                  score: null,
                  clip_url: null,
                  playback_sources: [],
                  preferred_transport: "file",
                  labels: ["person"],
                  media_start_time: now - 10,
                  media_end_time: now,
                  preview_url: null,
                  revision: "review",
                  related_event_ids: [],
                  reviewed: false,
                  snapshot_url: null,
                  sub_labels: [],
                  thumbnail_url: "/case-layout-thumbnail.svg",
                  zones: [],
                },
              ],
            };
          }
          if (message.type === "camera_optics/recordings/list") {
            const now = Date.now() / 1000,
              start = now - 10,
              hour = Math.floor(now / 3600) * 3600;
            return {
              days: [new Date().toISOString().slice(0, 10)],
              hours: [
                {
                  id: "hour",
                  camera: "driveway",
                  start_time: start,
                  end_time: now,
                  duration: 10,
                  download_url: "/case.mp4",
                  playback_sources: [],
                  preferred_transport: "file",
                  revision: "recording",
                  markers: [],
                  spans: [
                    { start_time: start, end_time: now, media_offset: 0 },
                  ],
                  selection_start_time: start,
                  selection_end_time: now,
                  selection_spans: [{ start_time: start, end_time: now }],
                  timeline_start_time: hour,
                  timeline_end_time: hour + 3600,
                },
              ],
            };
          }
          if (message.type === "camera_optics/cases/list")
            return {
              scopes: [
                {
                  entity_id: "camera.driveway",
                  id: "frigate:house",
                  name: "House Frigate",
                },
                {
                  entity_id: "camera.backyard",
                  id: "frigate:other",
                  name: "Other Frigate",
                },
              ],
              items: structuredClone(cases),
            };
          if (message.type === "camera_optics/exports/list")
            return { items: structuredClone(exports) };
          if (message.type === "camera_optics/cases/update") {
            messages.push(message.type);
            const item = cases.find(
              (c) =>
                c.entity_id === message.entity_id && c.id === message.case_id,
            );
            if (!item) throw new Error("Case not found");
            item.name = message.name ?? item.name;
            item.description = message.description ?? "";
            return { item: structuredClone(item) };
          }
          if (message.type === "camera_optics/cases/delete") {
            messages.push(message.type);
            const index = cases.findIndex(
              (c) =>
                c.entity_id === message.entity_id && c.id === message.case_id,
            );
            const item = cases[index];
            if (!item) throw new Error("Case not found");
            exports = exports.map((e) =>
              e.case_scope_id === item.scope_id && e.case_id === item.id
                ? { ...e, case_id: null }
                : e,
            );
            cases.splice(index, 1);
            return { success: true };
          }
          if (message.type === "camera_optics/exports/delete")
            throw new Error("Case removal must preserve exports");
          return undefined;
        },
      };
    },
    { caseName, exportName, ...options },
  );
  // Wait for the supplied configuration and HA data to reach the lazy stage.
  await expect(
    page.locator('wzc-reviews img[src*="case-layout-thumbnail"]'),
  ).toBeVisible();
  await page
    .locator("wzc-activity-stack-navigation")
    .getByRole("button", { name: "Exports" })
    .click();
}

async function constrainCompanionWindow(page: Page): Promise<void> {
  await page.locator("camera-optics-card").evaluate((element) => {
    document.documentElement.style.setProperty(
      "--safe-area-inset-bottom",
      "26px",
    );
    document.documentElement.style.cssText += ";height:100%;overflow:hidden";
    document.body.style.cssText =
      "margin:0;padding:56px 0 26px;box-sizing:border-box;height:100%;overflow:hidden";
    (element as HTMLElement).style.inlineSize = "390px";
  });
  await expect
    .poll(async () => {
      const box = (await page
        .locator("camera-optics-card ha-card")
        .boundingBox())!;
      return Math.abs(
        box.y + box.height - (await page.evaluate(() => innerHeight)),
      );
    })
    .toBeLessThan(1);
}

async function expectTileGeometry(
  tile: Locator,
  compact: boolean,
): Promise<void> {
  const measure = () =>
    tile.evaluate((element) => {
      const b = element.getBoundingClientRect(),
        text = element
          .querySelector(".details, .case-details")
          ?.getBoundingClientRect(),
        actions = element.querySelector(".actions")?.getBoundingClientRect();
      if (!text || !actions) throw new Error("Missing tile content");
      return {
        width: element.clientWidth,
        scrollWidth: element.scrollWidth,
        textBottom: text.bottom,
        textRight: text.right,
        actionTop: actions.top,
        actionLeft: actions.left,
        contained: [...element.querySelectorAll(".actions button")]
          .filter((button) => button.getBoundingClientRect().width > 0)
          .every((button) => {
            const a = button.getBoundingClientRect();
            return (
              a.width >= 44 &&
              a.height >= 44 &&
              a.left >= b.left - 1 &&
              a.right <= b.right + 1 &&
              a.top >= b.top - 1 &&
              a.bottom <= b.bottom + 1
            );
          }),
        bounds: { left: b.left, right: b.right, top: b.top, bottom: b.bottom },
        buttons: [...element.querySelectorAll(".actions button")]
          .filter((button) => button.getBoundingClientRect().width > 0)
          .map((button) => {
            const a = button.getBoundingClientRect();
            return {
              label: button.getAttribute("aria-label"),
              x: a.x,
              y: a.y,
              width: a.width,
              height: a.height,
              right: a.right,
              bottom: a.bottom,
            };
          }),
        css: {
          actionsDisplay: getComputedStyle(element.querySelector(".actions")!)
            .display,
          actionsMin: getComputedStyle(element.querySelector(".actions")!)
            .minBlockSize,
          rows: getComputedStyle(element).gridTemplateRows,
          height: getComputedStyle(element).height,
          minHeight: getComputedStyle(element).minHeight,
          maxHeight: getComputedStyle(element).maxHeight,
          alignSelf: getComputedStyle(element).alignSelf,
          transform: getComputedStyle(element).transform,
          parentRows: getComputedStyle(element.parentElement!).gridTemplateRows,
          scrollHeight: element.scrollHeight,
          parentHeight: element.parentElement!.getBoundingClientRect().height,
          thumbnail: getComputedStyle(
            element.querySelector(".thumbnail, .case-thumbnail")!,
          ).height,
          title: element.querySelector(".title")?.getBoundingClientRect()
            .height,
        },
      };
    });
  await expect
    .poll(async () => {
      const g = await measure();
      return g.contained ? "contained" : JSON.stringify(g);
    })
    .toBe("contained");
  const g = await measure();
  expect(g.scrollWidth).toBeLessThanOrEqual(g.width + 1);
  expect(g.contained, JSON.stringify(g)).toBe(true);
  if (compact) expect(g.textBottom).toBeLessThanOrEqual(g.actionTop + 1);
  else expect(g.textRight).toBeLessThanOrEqual(g.actionLeft + 1);
}

for (const width of [320, 480, 768, 1200]) {
  test(`case actions and export tiles remain usable at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({
      width: Math.max(width + 40, 400),
      height: 1000,
    });
    await installLibrary(page);
    const library = page.locator("wzc-exports");
    await library.evaluate((element, value) => {
      (element as HTMLElement).style.inlineSize = `${value}px`;
      (element as HTMLElement).style.maxInlineSize = `${value}px`;
    }, width);
    const free = library.locator(".tile").filter({ hasText: exportName });
    await expect(free).toBeVisible();
    await expectTileGeometry(free, width <= 600);
    await expect(library.locator("wzc-media-day-header")).toHaveCount(0);
    await library.getByRole("button", { name: "Show exports as grid" }).click();
    for (const action of await free.locator(".actions > button").all())
      expect((await action.boundingBox())?.width).toBeGreaterThanOrEqual(44);
    await library.getByRole("button", { name: "Show exports as list" }).click();
    await library.getByRole("tab", { name: "Cases", exact: true }).click();
    const item = library.locator(".case-tile").filter({ hasText: caseName });
    await expectTileGeometry(item, width <= 600);
    await library.screenshot({ path: testInfo.outputPath("cases-list.png") });
    await item.getByRole("button", { name: "Edit Case", exact: true }).click();
    const edit = library.getByRole("dialog", {
      name: "Edit Case",
      exact: true,
    });
    await edit.locator('input[name="name"]').fill("Updated case title");
    await edit
      .locator('textarea[name="description"]')
      .fill("Updated context notes");
    await edit.getByRole("button", { name: "Save", exact: true }).click();
    await expect(edit).toHaveCount(0);
    await library
      .getByRole("button", { name: "Open case Updated case title" })
      .click();
    await expect(library.locator(".case-title")).toHaveText(
      "Updated case title",
    );
    await expect(library.locator(".case-summary")).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(library.locator(".case-summary-copy .metadata")).toHaveText(
      /House Frigate$/,
    );
    await expect(library.locator(".case-description")).toHaveText(
      "Updated context notes",
    );
    await library.screenshot({ path: testInfo.outputPath("case-detail.png") });
    await library
      .locator(".case-summary")
      .getByRole("button", { name: "Remove Case", exact: true })
      .click();
    const remove = library.getByRole("dialog", {
      name: "Remove Case",
      exact: true,
    });
    await expect(remove).toContainText("No exports or videos will be deleted");
    await remove
      .getByRole("button", { name: "Remove Case", exact: true })
      .click();
    await expect(
      library.locator(".tile").filter({ hasText: "Driveway evidence" }),
    ).toBeVisible();
    await expect(
      library.locator(".tile").filter({ hasText: "Garage evidence" }),
    ).toBeVisible();
    await expect(library).not.toContainText("Other server evidence");
    await library.getByRole("tab", { name: "Cases", exact: true }).click();
    await expect(library.locator(".case-tile")).toHaveCount(1);
    await expect(library.locator(".case-tile")).toContainText(
      "Independent case",
    );
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { caseMutationMessages: string[] })
            .caseMutationMessages,
      ),
    ).toEqual(["camera_optics/cases/update", "camera_optics/cases/delete"]);
  });
}

for (const width of [320, 1000]) {
  test(`Activity Tile appearance applies to Reviews, Recordings and Exports at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: width + 40, height: 1000 });
    await installLibrary(page);
    const navigation = page.locator("wzc-activity-stack-navigation");
    for (const enabled of [false, true]) {
      await page.evaluate(
        (value) =>
          (
            window as unknown as { setTileAppearance(enabled: boolean): void }
          ).setTileAppearance(value),
        enabled,
      );
      for (const item of [
        { name: "Reviews", selector: "wzc-reviews wzc-activity-list .tile" },
        {
          name: "Recordings",
          selector: "wzc-recording-hourly .tile:not(.skeleton)",
        },
        { name: "Exports", selector: "wzc-exports .tile" },
      ]) {
        await navigation
          .getByRole("button", { name: item.name, exact: true })
          .click();
        const tile = page.locator(item.selector).first();
        await expect(tile).toBeVisible();
        if (enabled) {
          await expect(tile).not.toHaveCSS("border-top-left-radius", "0px");
          await expect(tile).not.toHaveCSS("box-shadow", "none");
        } else {
          await expect(tile).toHaveCSS("border-top-left-radius", "0px");
          await expect(tile).toHaveCSS("box-shadow", "none");
        }
      }
    }
  });
}

for (const height of [640, 844]) {
  test(`Android Companion export library renders and reaches its final tile at 390×${height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await installLibrary(page, {
      companion: true,
      exportsCount: 20,
      casesCount: 20,
    });
    await constrainCompanionWindow(page);
    const library = page.locator("wzc-exports");
    await expect(library.locator(".tile")).toHaveCount(20);
    const scroller = library.locator(".scroller");
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await page.screenshot({
      path: testInfo.outputPath("companion-export-bottom.png"),
      fullPage: true,
    });
    const geometry = await library.evaluate((element) => {
      const root = element.shadowRoot!;
      const scroller = root.querySelector(".scroller")!;
      const last = root.querySelector(".collection")!.lastElementChild!;
      const box = (element: Element) => {
        const b = element.getBoundingClientRect();
        return { top: b.top, bottom: b.bottom, height: b.height };
      };
      return {
        host: box(element),
        viewport: box(root.querySelector(".viewport")!),
        scroller: box(scroller),
        last: box(last),
        scrollHeight: scroller.scrollHeight,
        clientHeight: scroller.clientHeight,
        scrollTop: scroller.scrollTop,
        windowHeight: innerHeight,
      };
    });
    await testInfo.attach("export-geometry", {
      body: JSON.stringify(geometry, null, 2),
      contentType: "application/json",
    });
    expect(
      geometry.scroller.bottom,
      JSON.stringify(geometry),
    ).toBeLessThanOrEqual(height + 1);
    expect(geometry.last.bottom, JSON.stringify(geometry)).toBeLessThanOrEqual(
      Math.min(height - 26, geometry.scroller.bottom) + 1,
    );
    expect(geometry.last.top).toBeGreaterThanOrEqual(geometry.scroller.top - 1);
    expect(geometry.scroller.height).toBeGreaterThan(44);
    expect(errors).toEqual([]);
    await library.getByRole("tab", { name: "Cases", exact: true }).click();
    await expect(library.locator(".case-tile")).toHaveCount(20);
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    const lastCase = await library.locator(".case-tile").last().boundingBox();
    expect(lastCase!.y + lastCase!.height).toBeLessThanOrEqual(height - 26 + 1);
  });
}

test("Android Companion opens, seeks and closes a native MP4 export in its phone drawer", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/case.mp4*", (route) => {
    const range = route
      .request()
      .headers()
      .range?.match(/^bytes=(\d+)-(\d*)$/);
    if (!range)
      return route.fulfill({
        body: exportVideo,
        contentType: "video/mp4",
        headers: { "Accept-Ranges": "bytes" },
      });
    const start = Number(range[1]);
    const end = Math.min(
      exportVideo.length - 1,
      range[2] ? Number(range[2]) : exportVideo.length - 1,
    );
    return route.fulfill({
      status: 206,
      body: exportVideo.subarray(start, end + 1),
      contentType: "video/mp4",
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${exportVideo.length}`,
      },
    });
  });
  await installLibrary(page, { companion: true });
  await constrainCompanionWindow(page);
  await page.locator("wzc-exports .tile-player").first().click();
  const drawer = page.locator("wzc-recorded-media-bottom-drawer");
  await expect(drawer.locator("dialog")).toBeVisible();
  await expect
    .poll(() =>
      drawer.locator("dialog").evaluate((element) => {
        const transform = getComputedStyle(element).transform;
        return transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
      }),
    )
    .toBe(0);
  const video = drawer.locator("video");
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.readyState),
    )
    .toBeGreaterThanOrEqual(2);
  const videoBox = (await video.boundingBox())!;
  expect(videoBox.width).toBeGreaterThan(100);
  expect(videoBox.height).toBeGreaterThan(100);
  expect(videoBox.y).toBeGreaterThanOrEqual(0);
  expect(videoBox.y + videoBox.height).toBeLessThanOrEqual(844);
  await video.evaluate((element: HTMLVideoElement) => {
    element.currentTime = 2;
  });
  await expect
    .poll(() =>
      video.evaluate(
        (element: HTMLVideoElement) =>
          !element.seeking &&
          element.currentTime >= 2 &&
          element.readyState >= 2,
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      video.evaluate((element: HTMLVideoElement) => element.currentTime),
    )
    .toBeGreaterThan(2.05);
  await drawer.locator(".close").click();
  await expect(drawer.locator("dialog")).toHaveCount(0);
  await expect(page.locator("wzc-exports .tile")).toHaveCount(1);
  expect(errors).toEqual([]);
});

for (const [width, gap, font, activityGap] of [
  [390, undefined, undefined, undefined],
  [1100, undefined, undefined, undefined],
  [1100, 24, 20, undefined],
  [1100, 24, 20, 5],
] as const) {
  test(`activity views share one external Stage gap at ${width}px${gap ? " with theme overrides" : ""}${activityGap !== undefined ? " and an explicit activity gap" : ""}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    await installLibrary(page);
    if (gap && font) {
      await page.locator("camera-optics-card").evaluate(
        (element, values) => {
          const host = element as HTMLElement;
          host.style.setProperty("--wzc-stage-module-gap", `${values.gap}px`);
          host.style.setProperty("--wzc-font-size-medium", `${values.font}px`);
        },
        { gap, font },
      );
    }
    if (activityGap !== undefined) {
      await page.locator("camera-optics-card").evaluate((element, value) => {
        (element as HTMLElement).style.setProperty(
          "--wzc-stage-activity-gap",
          `${value}px`,
        );
      }, activityGap);
    }
    const toolbar = page
      .locator("wzc-activity-stack-navigation .stage-stack-button")
      .first();
    const cameraBar = page.locator("wzc-camera-navigation");
    const topGap = async () => {
      const [bar, control] = await Promise.all([
        cameraBar.boundingBox(),
        toolbar.boundingBox(),
      ]);
      return control!.y - bar!.y - bar!.height;
    };
    const reference = await topGap();
    const measure = async (moduleName: string) => {
      const [module, control] = await Promise.all([
        page.locator(moduleName).boundingBox(),
        toolbar.boundingBox(),
      ]);
      return module!.y - control!.y - control!.height;
    };
    await expect(
      page.locator("wzc-exports .case-tabs .tab").first(),
    ).toBeVisible();
    expect(await measure("wzc-exports")).toBeCloseTo(
      activityGap ?? reference / 2,
      0,
    );
    await expect(page.locator("wzc-exports")).toHaveCSS("padding-top", "0px");
    await page
      .locator("wzc-activity-stack-navigation")
      .getByRole("button", { name: "Recordings" })
      .click();
    await expect(
      page.locator("wzc-recording-navigation .day-content").first(),
    ).toBeVisible();
    expect(
      await measure('[data-layout-node$="default-recordings-module"]'),
    ).toBeCloseTo(activityGap ?? reference / 2, 0);
    await expect(
      page.locator('[data-layout-node$="default-recordings-module"]'),
    ).toHaveCSS("padding-top", "0px");
    await page
      .locator("wzc-activity-stack-navigation")
      .getByRole("button", { name: "Reviews" })
      .click();
    await expect(page.locator("wzc-reviews wzc-activity-list")).toBeVisible();
    expect(await measure("wzc-reviews")).toBeCloseTo(
      activityGap ?? reference / 2,
      0,
    );
    await expect(page.locator("wzc-reviews")).toHaveCSS("padding-top", "0px");
  });
}

test("phone exports preserve the saved title and full-height thumbnail through rotation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const generatedName = "driveway 2026-11-28 14:49:22 2026-11-28 14:50:10";
  await installLibrary(page, { companion: true, exportName: generatedName });
  const exports = page.locator("wzc-exports");
  for (const size of [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    const tile = exports
      .locator(".tile")
      .filter({ hasText: generatedName })
      .first();
    await expect(tile).toBeVisible();
    await expect(
      page.locator("camera-optics-card .stage-grid"),
    ).toHaveAttribute(
      "data-stage-variant",
      size.width > size.height ? "default" : "phone",
    );
    await expect(page.locator("camera-optics-card")).not.toHaveClass(
      /companion-rotation-settling/,
    );
    await expectTileGeometry(tile, true);
    await expect(tile.locator(".title")).toHaveText(generatedName);
    await expect(tile.locator(".title")).toBeVisible();
    await expect(tile.locator(".provider-name")).toBeHidden();
    await expect
      .poll(async () => {
        const thumb = (await tile.locator(".thumbnail").boundingBox())!;
        const bounds = (await tile.boundingBox())!;
        return Math.abs(thumb.width / bounds.width - 0.42);
      })
      .toBeLessThan(0.02);
    const thumb = (await tile.locator(".thumbnail").boundingBox())!;
    const bounds = (await tile.boundingBox())!;
    expect(Math.abs(thumb.y - bounds.y)).toBeLessThan(1);
    expect(Math.abs(thumb.height - bounds.height)).toBeLessThan(1);
    expect(
      await tile
        .locator(".title")
        .evaluate(
          (element) => element.scrollHeight <= element.clientHeight + 1,
        ),
    ).toBe(true);
    const add = exports.getByRole("button", { name: "Add Case", exact: true });
    await expect(add).toBeVisible();
    expect((await add.boundingBox())!.width).toBeLessThanOrEqual(48);
    await expect(add.locator("span")).toHaveCount(0);

    await expect(tile.locator(".actions button:visible")).toHaveCount(4);
    await expect(tile.locator("ha-dropdown")).toHaveCount(0);
    const tabs = exports.locator(".case-tabs .tab");
    await expect(tabs.first()).toHaveCSS("padding-left", "10.4px");
    await expect(tabs.last()).toHaveCSS("padding-right", "10.4px");
    const tabBounds = (await exports.locator(".case-tabs").boundingBox())!;
    const toolbarBounds = (await exports
      .locator(".case-actions")
      .boundingBox())!;
    expect(
      tabBounds.x + tabBounds.width <= toolbarBounds.x + 1 ||
        tabBounds.y + tabBounds.height <= toolbarBounds.y + 1,
    ).toBe(true);
    await tile.getByRole("button", { name: "Edit title", exact: true }).click();
    await expect(
      exports.getByRole("dialog", { name: "Edit title", exact: true }),
    ).toBeVisible();
    await exports
      .getByRole("dialog", { name: "Edit title", exact: true })
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
  }
});
