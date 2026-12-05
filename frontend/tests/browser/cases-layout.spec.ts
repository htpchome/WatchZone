import { expect, test, type Locator, type Page } from "@playwright/test";

const caseName = "Case with a long descriptive title and additional context";
const exportName =
  "Doorbell " + "recording-with-a-long-unbroken-export-name".repeat(4);

async function installLibrary(page: Page): Promise<void> {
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
      const messages: string[] = [];
      (
        window as unknown as { caseMutationMessages: string[] }
      ).caseMutationMessages = messages;
      const config = {
        type: "custom:camera-optics-card",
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
    { caseName, exportName },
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
        contained: [...element.querySelectorAll(".actions button")].every(
          (button) => {
            const a = button.getBoundingClientRect();
            return (
              a.width >= 44 &&
              a.height >= 44 &&
              a.left >= b.left - 1 &&
              a.right <= b.right + 1 &&
              a.top >= b.top - 1 &&
              a.bottom <= b.bottom + 1
            );
          },
        ),
        bounds: { left: b.left, right: b.right, top: b.top, bottom: b.bottom },
        buttons: [...element.querySelectorAll(".actions button")].map(
          (button) => {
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
          },
        ),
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
    for (const action of await free.locator(".actions button").all())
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
        { name: "Recordings", selector: "wzc-recordings .tile:not(.skeleton)" },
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
