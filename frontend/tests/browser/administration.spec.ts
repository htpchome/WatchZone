import { expect, test, type Page } from "@playwright/test";
import type { HomeAssistant } from "../../src/core/home-assistant";
import type {
  AdministrationSettings,
  DiagnosticRecord,
} from "../../src/api/administration";

async function openPanel(
  page: Page,
  width = 1100,
  records: readonly DiagnosticRecord[] = [],
) {
  await page.setViewportSize({ width, height: 740 });
  await page.route("**/administration-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{height:100%;margin:0;font:16px sans-serif}</style></head><body><script type="module" src="/@vite/client"></script><script type="module" src="/src/features/administration/index.ts"></script></body></html>',
    }),
  );
  await page.goto("/administration-fixture?config_entry=entry-1");
  await page.waitForFunction(() => !!customElements.get("wzc-administration"));
  await page.evaluate((records) => {
    const panel = document.createElement(
      "wzc-administration",
    ) as HTMLElement & { hass: HomeAssistant };
    const settings: AdministrationSettings = {
      entry_id: "entry-1",
      version: "test",
      preloaded_cameras: ["camera.c0"],
      camera_limit: 12,
      diagnostic_logging: records.length > 0,
      preload_status: [{ entity_id: "camera.c0", state: "pending" }],
    };
    const fixture = {
      calls: [] as Record<string, unknown>[],
      settings,
      fail: false,
      records,
    };
    (
      window as unknown as { administrationFixture: typeof fixture }
    ).administrationFixture = fixture;
    panel.hass = {
      states: Object.fromEntries(
        Array.from({ length: 16 }, (_, i) => [
          `camera.c${i}`,
          {
            entity_id: `camera.c${i}`,
            state: "idle",
            attributes: { friendly_name: `Camera ${i}` },
          },
        ]),
      ),
      connection: { subscribeMessage: async () => () => undefined },
      callWS: async <T>(
        message: Readonly<Record<string, unknown>>,
      ): Promise<T> => {
        fixture.calls.push({ ...message });
        if (fixture.fail) throw new Error("Not available");
        if (message.preloaded_cameras)
          fixture.settings = {
            ...fixture.settings,
            preloaded_cameras: message.preloaded_cameras as string[],
          };
        if (typeof message.diagnostic_logging === "boolean")
          fixture.settings = {
            ...fixture.settings,
            diagnostic_logging: message.diagnostic_logging,
          };
        return {
          ...fixture.settings,
          ...(message.include_diagnostics
            ? {
                backend_log: {
                  enabled: fixture.settings.diagnostic_logging,
                  record_limit: 200,
                  estimated_byte_limit: 196608,
                  estimated_bytes: 0,
                  evicted_records: 0,
                  rate_limited_events: 0,
                  records: fixture.records,
                },
              }
            : {}),
        } as T;
      },
      callService: async <T>() => undefined as T,
      hassUrl: (path) => path,
      language: "en",
    };
    document.body.append(panel);
  }, records);
  await expect(
    page.getByRole("heading", { name: "Preloaded Cameras" }),
  ).toBeVisible();
  return page.locator("wzc-administration");
}

const camera = (page: Page, i: number) =>
  page.getByRole("checkbox", { name: `Camera ${i} camera.c${i}`, exact: true });

test("isolated panel saves settings and bounds camera selection", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await openPanel(page);
  expect(
    await page.evaluate(
      () => customElements.get("camera-optics-card") === undefined,
    ),
  ).toBe(true);
  expect(
    requests.some((url) => /\/src\/(?:card|stage|providers)\//u.test(url)),
  ).toBe(false);
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  await camera(page, 1).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeDisabled();
  for (let i = 2; i < 12; i++) await camera(page, i).check();
  await expect(camera(page, 12)).toBeDisabled();
  await camera(page, 1).uncheck();
  await expect(camera(page, 12)).toBeEnabled();
});

test("phone panel reaches final camera and diagnostics while retaining drafts", async ({
  page,
}) => {
  const panel = await openPanel(page, 390);
  await camera(page, 1).check();
  await camera(page, 15).scrollIntoViewIfNeeded();
  await expect(camera(page, 15)).toBeInViewport();
  await page.getByRole("tab", { name: "Diagnostics", exact: true }).click();
  await expect(
    page.getByText("Capture disabled", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: "Enable diagnostic logging" })
    .check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(
    page.getByText("Capture enabled", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No retained messages.", { exact: false }),
  ).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download diagnostics" }).click();
  expect((await downloadPromise).suggestedFilename()).toBe(
    "camera_optics-diagnostics.json",
  );
  await page
    .getByRole("tab", { name: "Preloaded Cameras", exact: true })
    .click();
  await expect(camera(page, 1)).toBeChecked();
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toBeEnabled();
  expect(
    await panel.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
});

test("failed saves retain selections and support retry", async ({ page }) => {
  await openPanel(page);
  await camera(page, 1).check();
  await page.evaluate(() => {
    (
      window as unknown as { administrationFixture: { fail: boolean } }
    ).administrationFixture.fail = true;
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(camera(page, 1)).toBeChecked();
  await page.evaluate(() => {
    (
      window as unknown as { administrationFixture: { fail: boolean } }
    ).administrationFixture.fail = false;
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
});

for (const width of [390, 1100]) {
  test(`diagnostics displays readable activity and filters problems at ${width}px`, async ({
    page,
  }) => {
    const records: DiagnosticRecord[] = [
      {
        sequence: 1,
        first_occurred: "2026-12-06T15:00:01.000Z",
        last_occurred: "2026-12-06T15:00:01.000Z",
        level: "INFO",
        category: "browser.live",
        code: "live_playing",
        message:
          "Live video ready for presentation · camera.hall · webrtc · 742 ms",
        repeat_count: 1,
      },
      {
        sequence: 2,
        first_occurred: "2026-12-06T15:00:02.000Z",
        last_occurred: "2026-12-06T15:00:02.000Z",
        level: "WARNING",
        category: "browser.recording",
        code: "recorded_buffering",
        message: "Recorded media waiting for data · camera.hall",
        repeat_count: 3,
      },
      {
        sequence: 3,
        first_occurred: "2026-12-06T15:00:03.000Z",
        last_occurred: "2026-12-06T15:00:03.000Z",
        level: "ERROR",
        category: "browser.export",
        code: "recorded_failed",
        message:
          "Recorded media playback failed · camera.hall · transport_failed",
        repeat_count: 1,
      },
    ];
    const panel = await openPanel(page, width, records);
    await page.getByRole("tab", { name: "Diagnostics", exact: true }).click();
    const log = page.getByRole("list", { name: "Activity log" });
    await expect(log).toBeVisible();
    const entries = log.getByRole("listitem");
    await expect(entries).toHaveCount(3);
    await expect(entries.nth(0)).toContainText("ERROR");
    await expect(entries.nth(0)).toContainText(
      "Recorded media playback failed",
    );
    await expect(entries.nth(0)).toContainText(
      "browser.export · recorded_failed",
    );
    await expect(entries.nth(0).locator("time")).toHaveAttribute(
      "datetime",
      "2026-12-06T15:00:03.000Z",
    );
    await expect(entries.nth(0).locator("time")).toHaveText(/\d+:\d{2}:\d{2}/u);
    await expect(entries.nth(1)).toContainText("×3");
    await expect(entries.nth(2)).toContainText("742 ms");
    expect(
      await panel.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    expect(
      await log.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    const infoColor = await entries
      .nth(2)
      .locator(".log-level")
      .evaluate((element) => getComputedStyle(element).color);
    const errorColor = await entries
      .nth(0)
      .locator(".log-level")
      .evaluate((element) => getComputedStyle(element).color);
    expect(errorColor).not.toBe(infoColor);
    await page
      .getByRole("checkbox", { name: "Warnings and errors only" })
      .check();
    await expect(entries).toHaveCount(2);
    await expect(log).not.toContainText("Live video ready for presentation");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download diagnostics" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("camera_optics-diagnostics.json");
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
    const snapshot = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
      backend_log: { records: DiagnosticRecord[] };
    };
    expect(snapshot.backend_log.records).toHaveLength(3);
    expect(snapshot.backend_log.records[0]?.code).toBe("live_playing");
  });
}
