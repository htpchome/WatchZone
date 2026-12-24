import { openAdministration } from "./administration-fixture";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { DiagnosticRecord } from "../../src/api/administration";
import type { AdministrationSettings } from "../../src/api/administration";
import type {
  HomeAssistant,
  HomeAssistantMessage,
} from "../../src/core/home-assistant";

const camera = (page: Page, i: number) =>
  page.getByRole("checkbox", { name: `Camera ${i} camera.c${i}`, exact: true });

test("administration tabs share Camera Groups typography and row geometry", async ({
  page,
}) => {
  await openAdministration(
    page,
    1100,
    [],
    [
      {
        id: "custom:yard",
        name: "Yard",
        source: "custom",
        entity_ids: ["camera.c0"],
        unmapped_count: 0,
        can_edit: true,
      },
    ],
    {
      dashboards: [
        {
          dashboard_path: "security",
          title: "Security",
          enabled: false,
          require_admin: false,
          available: true,
          view_ids: [],
          views: [],
        },
      ],
      missing_dashboards: {},
    },
    {
      revision: 1,
      dashboards: [],
      bars: [
        {
          id: "one",
          name: "Security bar",
          devices: ["phone"],
          all_dashboards: true,
          assignments: [],
          position: "bottom",
          automatic: true,
          links: [],
        },
      ],
    },
  );
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "14px";
    document.body.style.fontSize = "14px";
    document.body.style.setProperty("--ha-line-height-normal", "1.6");
    const panel = document.querySelector(
      "wzc-administration",
    ) as HTMLElement & {
      hass: HomeAssistant;
    };
    const oldCall = panel.hass.callWS;
    panel.hass = {
      ...panel.hass,
      callWS: async <T>(message: HomeAssistantMessage): Promise<T> =>
        message.type === "camera_optics/archive_folders"
          ? ([
              {
                entity_id: "camera.c0",
                catalog: null,
                mode: "automatic",
                folders: {},
              },
            ] as T)
          : oldCall<T>(message),
    };
  });
  const selectTab = async (name: string) => {
    await page.getByRole("tab", { name, exact: true }).click();
    const heading = page.getByRole("heading", { name, exact: true });
    await expect(heading).toBeVisible();
    return heading;
  };
  const typography = (locator: Locator) =>
    locator.evaluate((element) => {
      const {
        fontSize,
        fontWeight,
        lineHeight,
        color,
        marginTop,
        marginBottom,
      } = getComputedStyle(element);
      return {
        fontSize,
        fontWeight,
        lineHeight,
        color,
        marginTop,
        marginBottom,
      };
    });
  const groupHeading = await selectTab("Camera Groups");
  const headingStyle = await typography(groupHeading);
  const intro = page.locator("section:visible > .guidance");
  const introStyle = await typography(intro);
  const groupRow = page.locator(".group-tile").first();
  const groupHeight = (await groupRow.boundingBox())!.height;
  const detailsStyle = await typography(groupRow.locator("small"));

  for (const [tab, rowSelector, metadataSelector] of [
    ["Preloaded Cameras", ".camera-row", "small"],
    ["Recorded Media Folders", "wzc-accordion-item details", ".subtitle"],
    ["Swipe Navigation", "wzc-accordion-item details", ""],
    ["Dashboard Navbars", ".navbar-row", "small"],
    ["Diagnostics", "", ""],
  ]) {
    expect(await typography(await selectTab(tab))).toEqual(headingStyle);
    if (tab !== "Dashboard Navbars")
      expect(await typography(intro)).toEqual(introStyle);
    if (!rowSelector) continue;
    const row = page.locator(`${rowSelector}:visible`).first();
    await expect(row).toBeVisible();
    expect((await row.boundingBox())!.height).toBeCloseTo(groupHeight, 0);
    if (metadataSelector) {
      const { fontSize, fontWeight, lineHeight, color } = await typography(
        row.locator(metadataSelector),
      );
      expect({ fontSize, fontWeight, lineHeight, color }).toEqual({
        fontSize: detailsStyle.fontSize,
        fontWeight: detailsStyle.fontWeight,
        lineHeight: detailsStyle.lineHeight,
        color: detailsStyle.color,
      });
    }
  }
});

test("recorded media folders use the Media Browser and save either quality", async ({
  page,
}) => {
  await openAdministration(page, 390);
  await page.evaluate(() => {
    const panel = document.querySelector(
      "wzc-administration",
    ) as HTMLElement & {
      hass: HomeAssistant;
    };
    const oldCall = panel.hass.callWS;
    const local = "media-source://media_source";
    const reolink = "media-source://reolink";
    const camera = reolink + "/CAM|test|0";
    const low = reolink + "/RES|test|0|sub";
    const high = reolink + "/RES|test|0|main";
    const folder = (title: string, media_content_id: string) => ({
      title,
      media_content_id,
      can_expand: true,
    });
    const catalog = {
      recording_format: "Reolink",
      source: reolink,
      camera,
      native: { low, high },
    };
    const copied = folder("Copied clips", local + "/local/copied");
    const media = new Map([
      [
        "",
        {
          ...folder("Media Sources", "media-source://"),
          children: [folder("My media", local), folder("Reolink", reolink)],
        },
      ],
      [
        local,
        { ...folder("My media", local + "/local/."), children: [copied] },
      ],
      [copied.media_content_id, { ...copied, children: [] }],
      [
        reolink,
        {
          ...folder("Reolink", reolink),
          children: [
            folder("Baby", camera),
            folder("Other camera", reolink + "/CAM|test|1"),
          ],
        },
      ],
      [
        camera,
        {
          ...folder("Baby", reolink + "/RESs|test|0"),
          children: [
            folder("Low resolution", low),
            folder("High resolution", high),
          ],
        },
      ],
    ]);
    let mode = "automatic";
    let folders = {};
    panel.hass = {
      ...panel.hass,
      callWS: async <T>(message: HomeAssistantMessage): Promise<T> => {
        if (message.type === "camera_optics/archive_folders") {
          if (message.mode === "manual") folders = message.folders as object;
          if (typeof message.mode === "string") mode = message.mode;
          return [
            { entity_id: "camera.c0", catalog, mode, folders },
            { entity_id: "camera.c1", catalog, mode: "automatic", folders: {} },
          ] as T;
        }
        if (message.type === "media_source/browse_media") {
          const result = media.get(String(message.media_content_id ?? ""));
          if (!result) throw new Error("Unexpected Media Browser folder");
          return result as T;
        }
        return oldCall<T>(message);
      },
    };
  });
  await page.getByRole("tab", { name: "Recorded Media Folders" }).click();
  const firstItem = page.locator('wzc-accordion-item[item-key="camera.c0"]');
  const first = firstItem.locator("summary");
  const second = page.locator(
    'wzc-accordion-item[item-key="camera.c1"] summary',
  );
  await expect(first).toContainText("Camera 0");
  await expect(first).toContainText("camera.c0");
  await expect(first.locator(".subtitle")).toHaveCSS("font-weight", "400");
  await expect(first.locator(".summary-text")).toHaveCSS("font-weight", "400");
  await expect(firstItem.locator("details")).not.toHaveAttribute("open", "");
  await expect(second).toBeVisible();
  await first.click();
  await second.click();
  await expect(firstItem.locator("details")).not.toHaveAttribute("open", "");
  await first.click();
  const manual = page.getByRole("switch", { name: "Assign folders manually" });
  await expect(manual).not.toBeChecked();
  await expect(page.getByText("Detected recording format")).toBeVisible();
  await manual.check();
  const high = page.getByRole("group", { name: "High resolution" });
  const low = page.getByRole("group", { name: "Low resolution" });
  const picker = page.getByRole("dialog", { name: "Choose a media folder" });
  await high.getByRole("button", { name: "Browse Media" }).click();
  await picker.getByRole("button", { name: "My media" }).click();
  await picker.getByRole("button", { name: "Copied clips" }).click();
  await picker.getByRole("button", { name: "Use this folder" }).click();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await save.click();
  await expect(first).toContainText("Manual");
  await expect(high.getByText("My media / local/copied")).toBeVisible();
  await expect(low.getByText("No folder assigned")).toBeVisible();
  await manual.uncheck();
  await save.click();
  await expect(first).toContainText("Automatic");
  await expect(high).toBeHidden();
  await manual.check();
  await expect(high.getByText("My media / local/copied")).toBeVisible();
  await low.getByRole("button", { name: "Browse Media" }).click();
  await picker.getByRole("button", { name: "Reolink" }).click();
  await expect(
    picker.getByRole("button", { name: "Other camera" }),
  ).toHaveCount(0);
  await picker.getByRole("button", { name: "Baby" }).click();
  await expect(
    picker.getByRole("button", { name: "High resolution" }),
  ).toHaveCount(0);
  await picker.getByRole("button", { name: "Low resolution" }).click();
  await picker.getByRole("button", { name: "Use this folder" }).click();
  await expect(low.getByText("Reolink / Low resolution")).toBeVisible();
});

test("Diagnostics validates, saves and clears WebRTC candidates", async ({
  page,
}) => {
  await openAdministration(page);
  await page.getByRole("tab", { name: "Diagnostics", exact: true }).click();
  const candidates = page.getByRole("textbox", {
    name: "WebRTC candidates",
    exact: true,
  });
  const save = page.getByRole("button", { name: "Save WebRTC candidates" });
  const initialSaveHeight = (await save.boundingBox())!.height;
  await candidates.evaluate((textarea) => {
    textarea.style.blockSize = "13rem";
  });
  expect((await save.boundingBox())!.height).toBe(initialSaveHeight);
  await expect(save).toBeDisabled();
  await candidates.fill("192.168.50.10:18555");
  await save.click();
  await expect(candidates).toHaveAttribute("aria-invalid", "true");
  await candidates.fill("192.168.50.10\n100.64.0.10");
  await save.click();
  await expect(page.getByText("Settings saved.")).toBeVisible();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(candidates).toHaveValue("192.168.50.10\n100.64.0.10");
  await candidates.fill("");
  await save.click();
  await expect(save).toBeDisabled();
  await expect(candidates).toHaveValue("");
});

test("Diagnostics updates preload status while the tab is open", async ({
  page,
}) => {
  await page.clock.install();
  await openAdministration(page);
  await page.getByRole("tab", { name: "Diagnostics", exact: true }).click();
  await expect(page.getByText("Camera 0: Waiting for camera")).toBeVisible();
  const download = page.getByRole("link", { name: "Download diagnostics" });
  const downloadUrl = await download.getAttribute("href");

  await page.evaluate(() => {
    const { administrationFixture: fixture } = window as unknown as {
      administrationFixture: { settings: AdministrationSettings };
    };
    fixture.settings = {
      ...fixture.settings,
      preload_status: [{ entity_id: "camera.c0", state: "warm" }],
    };
  });
  await page.clock.runFor(5_000);
  await expect(page.getByText("Camera 0: Ready")).toBeVisible();
  await expect(download).toHaveAttribute("href", downloadUrl!);

  const requests = () =>
    page.evaluate(
      () =>
        (
          window as unknown as {
            administrationFixture: { calls: Record<string, unknown>[] };
          }
        ).administrationFixture.calls,
    );
  const calls = await requests();
  expect(calls.filter((call) => call.include_diagnostics)).toHaveLength(1);
  await page
    .getByRole("tab", { name: "Preloaded Cameras", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Preloaded Cameras" }),
  ).toBeVisible();
  await page.clock.runFor(5_000);
  expect(await requests()).toEqual(calls);
});

test("isolated panel saves settings and bounds camera selection", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await openAdministration(page);
  await expect(
    page.getByText("Preloading is not recommended for battery-only cameras", {
      exact: false,
    }),
  ).toBeVisible();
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
  const panel = await openAdministration(page, 390);
  const cameraList = page.getByRole("group", { name: "Preloaded Cameras" });
  await expect
    .poll(() => cameraList.evaluate((list) => list.clientHeight))
    .toBeGreaterThanOrEqual(7 * 64);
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
  await openAdministration(page);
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
    const panel = await openAdministration(page, width, records);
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

test("uses the same action-button dimensions across administration tabs", async ({
  page,
}) => {
  await openAdministration(page, 390, [], [], {
    dashboards: [
      {
        dashboard_path: "security",
        title: "Security",
        enabled: false,
        require_admin: false,
        available: true,
        view_ids: [],
        views: [],
      },
    ],
    missing_dashboards: {},
  });

  const checkAction = async (name: string) => {
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button).toHaveCSS("min-block-size", "40px");
    await expect(button).toHaveCSS("border-radius", "20px");
    await expect(button).toHaveCSS("padding-inline-start", "18px");
  };

  await checkAction("Save");
  await page.getByRole("tab", { name: "Camera Groups", exact: true }).click();
  await checkAction("Add camera group");
  await page
    .getByRole("tab", { name: "Swipe Navigation", exact: true })
    .click();
  await page.getByText("Security", { exact: true }).click();
  await checkAction("Save");
  await page
    .getByRole("tab", { name: "Dashboard Navbars", exact: true })
    .click();
  await checkAction("Add Navbar");
  await page.getByRole("tab", { name: "Diagnostics", exact: true }).click();
  await checkAction("Refresh");
});
