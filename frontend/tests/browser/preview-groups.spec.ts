import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import type { HomeAssistantApi } from "../../src/core/home-assistant";
import type { CameraGroup } from "../../src/api/camera-groups";

const groups: CameraGroup[] = [
  {
    id: "custom:front",
    name: "Front",
    source: "custom",
    entity_ids: [
      "camera.preview_1",
      "camera.preview_3",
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
    entity_ids: ["camera.preview_1", "camera.preview_2"],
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

    // A group write from the editor invalidates this active reader in the same
    // connection realm. Removing the selected group returns to All safely.
    await preview.evaluate(async (element) => {
      const fixture = (
        window as unknown as { previewFixture: { groups: unknown[] } }
      ).previewFixture;
      fixture.groups = [];
      const apiPath = "/src/api/camera-groups.ts";
      const { deleteCameraGroup } = await import(apiPath);
      await deleteCameraGroup(
        (element as HTMLElement & { api: HomeAssistantApi }).api,
        1,
        "provider:back",
      );
    });
    await expect(preview.locator("wzc-preview-tile")).toHaveCount(8);
    await expect(preview.locator(".group-trigger")).toHaveCount(0);
    await expect(first).toHaveAttribute("data-preserved", "yes");
  });
