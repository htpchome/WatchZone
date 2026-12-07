import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import type { CameraGroup } from "../../src/api/camera-groups";

const groups: CameraGroup[] = [
  {
    id: "custom:front",
    name: "Front",
    source: "custom",
    entity_ids: [
      "camera.preview_3",
      "camera.preview_1",
      "camera.not_configured",
    ],
    unmapped_count: 0,
    can_edit: true,
  },
  {
    id: "provider:back",
    name: "Back",
    source: "provider",
    scope_id: "instance",
    scope_name: "Frigate",
    entity_ids: ["camera.preview_2", "camera.preview_1"],
    unmapped_count: 0,
    can_edit: true,
  },
  {
    id: "custom:elsewhere",
    name: "Elsewhere",
    source: "custom",
    entity_ids: ["camera.not_configured"],
    unmapped_count: 0,
    can_edit: true,
  },
];

for (const phone of [false, true])
  test(`Preview selects shared custom/native groups without replacing retained tiles (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await installPreview(page, phone ? 390 : 1100, phone, 900, { groups });
    const preview = page.locator("wzc-camera-preview");
    const first = preview.locator('[data-entity-id="camera.preview_1"]');
    await first.evaluate((tile) => tile.setAttribute("data-preserved", "yes"));
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    const picker = preview.getByRole("dialog", { name: "Choose camera group" });
    await expect(picker).toBeVisible();
    await picker
      .getByRole("radio", { name: "All cameras", exact: true })
      .focus();
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(
      preview.getByRole("button", { name: "All cameras", exact: true }),
    ).toBeFocused();
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    await expect(picker.getByRole("radio")).toHaveCount(3);
    await expect(
      picker.getByRole("radio", { name: "Elsewhere", exact: true }),
    ).toHaveCount(0);
    await picker.getByRole("radio", { name: "Front", exact: true }).click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(2);
    await expect(preview.locator("wzc-preview-tile").first()).toHaveAttribute(
      "data-entity-id",
      "camera.preview_3",
    );
    await expect(first).toHaveAttribute("data-preserved", "yes");
    await expect(
      preview.locator('[data-entity-id="camera.preview_3"]'),
    ).toBeVisible();
    await expect(
      preview.locator('[data-entity-id="camera.not_configured"]'),
    ).toHaveCount(0);
    await preview.getByRole("button", { name: "Front", exact: true }).click();
    await picker.getByRole("radio", { name: "Back", exact: true }).click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(2);
    await expect(first).toHaveAttribute("data-preserved", "yes");
    await expect(
      preview.locator('[data-entity-id="camera.preview_2"]'),
    ).toBeVisible();
    await expect(preview.locator("wzc-preview-tile").first()).toHaveAttribute(
      "data-entity-id",
      "camera.preview_2",
    );

    // Administration is independently bundled. Opening the picker refreshes
    // backend changes; removing the selected group returns safely to All.
    await page.evaluate(() => {
      const fixture = (
        window as unknown as { previewFixture: { groups: unknown[] } }
      ).previewFixture;
      fixture.groups = [];
    });
    await preview.getByRole("button", { name: "Back", exact: true }).click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(8);
    await expect(preview.locator(".group-trigger")).toHaveCount(0);
    await expect(first).toHaveAttribute("data-preserved", "yes");
  });

for (const phone of [false, true])
  test(`Preview card group opt-out avoids discovery and preserves configured camera order (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await installPreview(page, phone ? 390 : 1100, phone, 900, {
      groups,
      includeGroups: false,
    });
    const preview = page.locator("wzc-camera-preview");
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(8);
    await expect(preview.locator(".group-trigger")).toHaveCount(0);
    await expect(preview.locator("wzc-preview-tile").first()).toHaveAttribute(
      "data-entity-id",
      "camera.preview_1",
    );
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { previewFixture: { groupCalls: string[] } })
            .previewFixture.groupCalls,
      ),
    ).toEqual([]);
  });
