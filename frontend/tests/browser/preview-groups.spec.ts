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
    provider_name: "Frigate",
    scope_id: "instance",
    scope_name: "Home NVR",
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
    const trigger = preview.locator(".toolbar").getByRole("button", {
      name: "All cameras",
      exact: true,
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const picker = preview.getByRole("dialog", { name: "Choose camera group" });
    await expect(picker).toBeVisible();
    await picker
      .getByRole("button", { name: "All cameras", exact: true })
      .focus();
    await page.keyboard.press("ArrowDown");
    await expect(
      picker.getByRole("button", { name: "Front", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(picker).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    await expect(picker.getByRole("button")).toHaveCount(3);
    await expect(
      picker.getByRole("button", { name: "Elsewhere", exact: true }),
    ).toHaveCount(0);
    await picker.getByRole("button", { name: "Front", exact: true }).click();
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
    await picker
      .getByRole("button", { name: "Back (Frigate)", exact: true })
      .click();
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
    await preview
      .getByRole("button", { name: "Back (Frigate)", exact: true })
      .click();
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
      cameraGroups: [],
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

for (const phone of [false, true])
  test(`Preview offers only this card's chosen backend groups (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await installPreview(page, phone ? 390 : 1100, phone, 900, {
      groups,
      cameraGroups: ["provider:back", "custom:temporarily_missing"],
    });
    const preview = page.locator("wzc-camera-preview");
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    const picker = preview.getByRole("dialog", { name: "Choose camera group" });
    await expect(picker.getByRole("button")).toHaveCount(2);
    await expect(
      picker.getByRole("button", { name: "Back (Frigate)", exact: true }),
    ).toBeVisible();
    await expect(
      picker.getByRole("button", { name: "Front", exact: true }),
    ).toHaveCount(0);
    await picker
      .getByRole("button", { name: "Back (Frigate)", exact: true })
      .click();
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(2);
    await expect(preview.locator("wzc-preview-tile").first()).toHaveAttribute(
      "data-entity-id",
      "camera.preview_2",
    );
    await page.locator("camera-optics-card").evaluate((element) => {
      const fixture = (
        window as unknown as {
          previewFixture: { config: Record<string, unknown> };
        }
      ).previewFixture;
      fixture.config = {
        ...fixture.config,
        preview_page: { camera_groups: ["custom:front"] },
      };
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        fixture.config,
      );
    });
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(8);
    await preview
      .getByRole("button", { name: "All cameras", exact: true })
      .click();
    await expect(picker.getByRole("button")).toHaveCount(2);
    await expect(
      picker.getByRole("button", { name: "Front", exact: true }),
    ).toBeVisible();
    await expect(
      picker.getByRole("button", { name: "Back (Frigate)", exact: true }),
    ).toHaveCount(0);
  });

test("Legacy group opt-out still skips backend discovery", async ({ page }) => {
  await installPreview(page, 1100, false, 900, {
    groups,
    includeGroups: false,
  });
  await expect(page.locator("wzc-camera-preview .group-trigger")).toHaveCount(
    0,
  );
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { previewFixture: { groupCalls: string[] } })
          .previewFixture.groupCalls,
    ),
  ).toEqual([]);
});
