import { writeFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type {
  HomeAssistant,
  HomeAssistantApi,
} from "../../src/core/home-assistant";
import { installRecordings } from "./recording-history-fixture";

async function installActivity(page: Page, phone: boolean) {
  await installRecordings(page, {
    dark: false,
    phone,
    reviewCount: 16,
    hourCount: 16,
  });
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & {
      hass: HomeAssistant;
      setConfig(config: unknown): void;
    };
    const recordingModule = element.shadowRoot!.querySelector(
      "wzc-recording-hourly",
    ) as HTMLElement & { api: HomeAssistantApi };
    const callWS = recordingModule.api.callWS.bind(recordingModule.api);
    const previous: HomeAssistant = {
      config: { time_zone: "UTC" },
      locale: { language: "en", time_zone: "server", time_format: "24" },
      states: Object.fromEntries(
        ["front", "back"].map((name) => [
          `camera.${name}`,
          {
            entity_id: `camera.${name}`,
            state: "streaming",
            attributes: { friendly_name: name },
          },
        ]),
      ),
      connection: { subscribeMessage: async () => () => undefined },
      hassUrl: (path) => path,
      callService: async <T>() => undefined as T,
      callWS,
    };
    const cases = Array.from({ length: 16 }, (_, index) => ({
      id: `case-${index}`,
      name: `Case ${index + 1}`,
      description: "Context",
      created_time: 1796482800 - index * 3600,
      updated_time: 1796482800 - index * 3600,
      scope_id: "frigate:front",
      scope_name: "Source",
      entity_id: "camera.front",
      download_path: "/history-recording.mp4",
    }));
    const exports = Array.from({ length: 32 }, (_, index) => ({
      id: `export-${index}`,
      entity_id: "camera.front",
      camera: "front",
      name: `Export ${index + 1}`,
      case_id: index < 16 ? null : cases[index - 16].id,
      case_scope_id: "frigate:front",
      created_time: 1796482800 - index * 60,
      download_path: "/history-recording.mp4?download=true",
      in_progress: false,
      provider_name: "Source",
      revision: `export-${index}`,
      thumbnail_path: "/history-thumbnail.svg",
      video_path: "/history-recording.mp4",
    }));
    previous.callWS = async <T>(
      message: Readonly<Record<string, unknown>>,
    ): Promise<T> => {
      if (message.type === "camera_optics/exports/list")
        return { items: exports } as T;
      if (message.type === "camera_optics/cases/list")
        return {
          scopes: [
            {
              id: "frigate:front",
              name: "Source",
              entity_id: "camera.front",
            },
          ],
          items: cases,
        } as T;
      return callWS<T>(message as { type: string });
    };
    card.hass = previous;
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "fit_viewport",
      card_height_mode_phone: "fit_viewport",
      view_timelapse_on_thumbnail_hover: false,
      cameras: [
        { entity_id: "camera.front", title: "Front porch" },
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
  });
}

async function allocation(module: Locator) {
  await expect(module).toBeVisible();
  if (await module.evaluate((element) => element.matches(".stage-stack")))
    await expect(
      module.locator(
        ":scope > .stage-stack-content > .module-slot.placeable-ready > *",
      ),
    ).toBeVisible();
  return module.evaluate((element) => {
    const rect = element.getBoundingClientRect(),
      slot = element.parentElement!,
      outer = slot.getBoundingClientRect(),
      slotStyle = getComputedStyle(slot);
    const top = outer.top + parseFloat(slotStyle.paddingTop),
      bottom = outer.bottom - parseFloat(slotStyle.paddingBottom);
    if (parseFloat(getComputedStyle(element).paddingTop) !== 0)
      throw Error(
        `${element.localName} consumes content allocation with host padding`,
      );
    if (Math.abs(rect.top - top) > 1 || Math.abs(rect.bottom - bottom) > 1)
      throw Error(
        `${element.localName} ${rect.top}..${rect.bottom} does not fill allocated ${top}..${bottom}`,
      );
    const root = element.shadowRoot;
    const content = element.querySelector(":scope > .stage-stack-content");
    const viewport =
      content ??
      root?.querySelector(".viewport") ??
      root
        ?.querySelector("wzc-activity-list")
        ?.shadowRoot?.querySelector(".viewport");
    if (content) {
      const activeModule = content.querySelector(
        ".module-slot.placeable-ready > *",
      );
      if (!activeModule) throw Error("Missing active recording module");
      const active = activeModule.getBoundingClientRect();
      const allocation = content.getBoundingClientRect();
      if (
        Math.abs(active.top - allocation.top) > 1 ||
        Math.abs(active.bottom - allocation.bottom) > 1
      )
        throw Error(
          `${activeModule.localName} does not fill its nested stack content`,
        );
    }
    if (!viewport) throw Error(`Missing viewport in ${element.localName}`);
    const inner = viewport.getBoundingClientRect();
    if (
      (content
        ? inner.top < rect.top - 1
        : Math.abs(inner.top - rect.top) > 1) ||
      Math.abs(inner.bottom - rect.bottom) > 1
    )
      throw Error(
        `${element.localName} viewport ${inner.top}..${inner.bottom} differs from host ${rect.top}..${rect.bottom}`,
      );
    const surface = slot.closest('[data-layout-node$="activity-surface"]')!;
    return {
      // Native browser scrolling may move the viewport while clicking tabs.
      // Compare the shared allocation in document coordinates.
      top: rect.top + window.scrollY,
      bottom: rect.bottom + window.scrollY,
      moduleHeight: rect.height,
      slotHeight: bottom - top,
      viewportHeight: inner.height,
      activityGap: getComputedStyle(surface).rowGap,
    };
  });
}

async function lastRow(scroller: Locator, rows: Locator) {
  await expect(rows.last()).toBeAttached();
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect
    .poll(async () => {
      const [box, last] = await Promise.all([
        scroller.boundingBox(),
        rows.last().boundingBox(),
      ]);
      return last!.y + last!.height - box!.y - box!.height;
    })
    .toBeLessThanOrEqual(1);
  const [box, last] = await Promise.all([
    scroller.boundingBox(),
    rows.last().boundingBox(),
  ]);
  expect(last!.y).toBeGreaterThanOrEqual(box!.y - 1);
}

for (const size of [
  { width: 390, height: 900, phone: true },
  { width: 1100, height: 900, phone: false },
  { width: 844, height: 390, phone: true },
]) {
  test(`activity views fill shared allocation and expose final rows at ${size.width}x${size.height}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(size);
    await installActivity(page, size.phone);
    const navigation = page.getByRole("navigation", {
      name: "Activity modules",
      exact: true,
    });
    const bounds: Array<
      Awaited<ReturnType<typeof allocation>> & { view: string }
    > = [];
    await navigation
      .getByRole("button", { name: "Reviews", exact: true })
      .click();
    const reviews = page.locator("wzc-reviews"),
      reviewList = reviews.locator("wzc-activity-list");
    await expect(reviewList.locator(".tile")).toHaveCount(16);
    bounds.push({ view: "Reviews", ...(await allocation(reviews)) });
    const [inner, outer] = await Promise.all([
      reviewList.boundingBox(),
      reviews.boundingBox(),
    ]);
    expect(Math.abs(inner!.height - outer!.height)).toBeLessThan(1);
    await lastRow(reviewList.locator(".scroller"), reviewList.locator(".tile"));
    await navigation
      .getByRole("button", { name: "Recordings", exact: true })
      .click();
    const recordings = page.locator(
      '[data-layout-node$="default-recordings-module"]',
    );
    for (const view of ["Hourly", "Timeline", "Details", "Events"]) {
      await recordings.getByRole("tab", { name: view, exact: true }).click();
      await expect(
        recordings.getByRole("tab", { name: view, exact: true }),
      ).toHaveAttribute("aria-selected", "true");
      bounds.push({ view, ...(await allocation(recordings)) });
      if (view === "Hourly") {
        await expect(recordings.locator(".tile:not(.skeleton)")).toHaveCount(
          16,
        );
        await lastRow(
          recordings.locator(".scroller"),
          recordings.locator(".tile:not(.skeleton)"),
        );
      } else if (view === "Timeline") {
        const history = recordings.locator("wzc-recording-history"),
          tools = history.locator(".timeline-tools");
        await expect(history.locator("wzc-timeline")).toBeVisible();
        const [body, bar] = await Promise.all([
          history.boundingBox(),
          tools.boundingBox(),
        ]);
        expect(
          Math.abs(bar!.y + bar!.height - body!.y - body!.height),
        ).toBeLessThan(1);
        await tools.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        const button = (await tools.getByRole("button").last().boundingBox())!;
        expect(button.y + button.height).toBeLessThanOrEqual(
          bar!.y + bar!.height + 1,
        );
      } else {
        const list = recordings.locator("wzc-recording-history-list"),
          rows = list.locator(
            view === "Details" ? ".detail-tile" : ".event-tile",
          );
        await expect(rows).toHaveCount(16);
        await lastRow(list.locator(".review-list"), rows);
      }
    }
    await navigation
      .getByRole("button", { name: "Exports", exact: true })
      .click();
    const exports = page.locator("wzc-exports");
    await expect(exports.locator(".tile:not(.draft)")).toHaveCount(16);
    bounds.push({ view: "Exports", ...(await allocation(exports)) });
    await lastRow(
      exports.locator(".scroller"),
      exports.locator(".tile:not(.draft)"),
    );
    await exports.getByRole("tab", { name: "Cases", exact: true }).click();
    await expect(exports.locator(".case-tile")).toHaveCount(16);
    bounds.push({ view: "Cases", ...(await allocation(exports)) });
    await lastRow(exports.locator(".scroller"), exports.locator(".case-tile"));
    const geometryPath = testInfo.outputPath("activity-allocation.json");
    writeFileSync(geometryPath, JSON.stringify(bounds, null, 2));
    await testInfo.attach("activity-allocation", {
      path: geometryPath,
      contentType: "application/json",
    });
    expect(
      Math.max(...bounds.map((value) => value.top)) -
        Math.min(...bounds.map((value) => value.top)),
    ).toBeLessThan(1);
    expect(
      Math.max(...bounds.map((value) => value.bottom)) -
        Math.min(...bounds.map((value) => value.bottom)),
    ).toBeLessThan(1);
  });
}
