import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

for (const width of [390, 1000]) {
  test(`Summary groups one review per bubble and row at ${width}px`, async ({
    page,
  }) => {
    await page.clock.setFixedTime(new Date("2026-12-20T02:00:00Z"));
    await installPreview(page, width, width === 390, 900, {
      timezone: "America/Chicago",
      groups: [
        {
          id: "custom:outside",
          name: "Outside",
          source: "custom",
          entity_ids: ["camera.preview_1", "camera.preview_3"],
          unmapped_count: 0,
          can_edit: true,
        },
      ],
    });
    const preview = page.locator("wzc-camera-preview");
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    await preview.getByRole("radio", { name: "Outside", exact: true }).click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(2);

    await page.evaluate(() => {
      const fixture = (
        window as unknown as {
          previewFixture: {
            hass: {
              locale: { language: string; time_zone?: string };
              callWS(message: Record<string, unknown>): Promise<unknown>;
            };
            summaryCalls: Record<string, unknown>[];
          };
        }
      ).previewFixture;
      const original = fixture.hass.callWS;
      const card = document.querySelector(
        "camera-optics-card",
      ) as HTMLElement & { hass: typeof fixture.hass };
      fixture.summaryCalls = [];
      fixture.hass.callWS = async (message) => {
        if (
          message.type !== "camera_optics/reviews/list" ||
          message.summary_only !== true ||
          !message.selected_date
        )
          return original(message);
        fixture.summaryCalls.push(message);
        if (message.selected_date !== "2026-12-19") return { items: [] };
        const front = message.entity_id === "camera.preview_1";
        const start =
          Date.parse(front ? "2026-12-20T01:20:00Z" : "2026-12-20T01:05:00Z") /
          1000;
        return {
          items: [
            {
              id: front ? "front-review" : "other-review",
              start_time: start,
              end_time: start + 45,
              classification: front ? "alert" : "detection",
              labels: front ? ["person", "car"] : ["animal"],
              sub_labels: [],
              related_event_ids: ["event-1", "event-2"],
              reviewed: false,
              zones: [],
            },
          ],
        };
      };
      card.style.setProperty("--primary-color", "rgb(12, 105, 87)");
    });

    await expect(page.locator("wzc-camera-summary")).toHaveCount(0);
    await preview
      .getByRole("button", { name: "Summary Page", exact: true })
      .click();
    const summary = page.getByRole("region", { name: "Summary Page" });
    const timeline = summary.getByRole("region", { name: "Timeline" });
    const rows = summary.getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await expect(timeline.getByRole("button")).toHaveCount(2);
    await expect(
      timeline.getByRole("button", { name: /Camera 1/ }),
    ).toBeInViewport();
    await expect(rows.first()).toContainText("person");
    await expect(rows.first()).toContainText("car");
    await expect(rows.first()).toContainText("7:20");
    await expect(summary.locator("img, video")).toHaveCount(0);
    await expect(
      summary.getByRole("button", { name: "Camera Preview" }),
    ).toHaveCSS("color", "rgb(12, 105, 87)");
    await timeline.getByRole("button", { name: /Camera 1/ }).click();
    await expect(rows.first().getByRole("button")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await rows.last().getByRole("button").click();
    await expect(
      timeline.getByRole("button", { name: /Camera 3/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(summary.getByRole("button", { name: "Next" })).toBeDisabled();
    await summary.getByRole("button", { name: "Prev", exact: true }).click();
    await expect(summary.getByText("No activity for this day.")).toBeVisible();
    await summary.getByRole("button", { name: "Today", exact: true }).click();
    await expect(rows).toHaveCount(2);
    const requests = await page.evaluate(
      () =>
        (
          window as unknown as {
            previewFixture: { summaryCalls: Record<string, unknown>[] };
          }
        ).previewFixture.summaryCalls,
    );
    expect(new Set(requests.map(({ entity_id }) => entity_id))).toEqual(
      new Set(["camera.preview_1", "camera.preview_3"]),
    );
    expect(
      requests.every(
        ({ summary_only, timezone }) =>
          summary_only && timezone === "America/Chicago",
      ),
    ).toBe(true);
    await summary.getByRole("button", { name: "Camera Preview" }).click();
    await expect(preview).toBeVisible();
    await expect(summary).toHaveCount(0);
  });
}
