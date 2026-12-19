import { expect, test } from "@playwright/test";
import type { CameraGroup } from "../../src/api/camera-groups";
import { openAdministration } from "./administration-fixture";

const groups: CameraGroup[] = [
  {
    id: "custom:yard",
    name: "Yard",
    source: "custom",
    entity_ids: ["camera.c0", "camera.c1", "camera.c2"],
    unmapped_count: 0,
    can_edit: true,
  },
  {
    id: "provider:doors",
    name: "Doors",
    source: "provider",
    provider_name: "Frigate",
    scope_id: "frigate:one",
    scope_name: "Home NVR",
    entity_ids: ["camera.c1", "camera.c0"],
    unmapped_count: 0,
    can_edit: true,
  },
];

for (const width of [390, 1100])
  test(`Integration administration owns shared groups and compact ordered members at ${width}px`, async ({
    page,
    browserName,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    const administration = await openAdministration(page, width, [], groups);
    expect(requests.some((url) => /\/camera-groups\//u.test(url))).toBe(false);
    await administration
      .getByRole("tab", { name: "Camera Groups", exact: true })
      .click();
    const panel = administration.locator("wzc-camera-groups-panel");
    await expect(
      panel.getByRole("button", { name: "Edit Yard", exact: true }),
    ).toBeVisible();
    const removeYard = panel.getByRole("button", {
      name: "Remove Yard",
      exact: true,
    });
    const confirmation = panel.getByRole("dialog", { name: "Are you sure?" });
    await removeYard.click();
    await expect(confirmation).toBeVisible();
    await expect(confirmation).toContainText(
      "Cameras and recordings will remain available",
    );
    await expect(confirmation).not.toContainText("This also removes");
    await confirmation
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(confirmation).toBeHidden();
    await expect(removeYard).toBeFocused();
    await removeYard.click();
    await page.keyboard.press("Escape");
    await expect(confirmation).toBeHidden();
    await expect(removeYard).toBeFocused();
    await expect(
      panel.getByRole("button", { name: "Save group order", exact: true }),
    ).toHaveCount(0);
    await panel.getByRole("button", { name: "Edit Yard", exact: true }).click();
    const form = panel.locator("form");
    const members = form.locator("wzc-sortable-list[data-members]");
    await expect(members.locator("wzc-sortable-tile")).toHaveCount(3);
    const first = members.locator("wzc-sortable-tile").first();
    await expect(first).toHaveAttribute("item-key", "camera.c0");
    expect((await first.boundingBox())!.height).toBeLessThan(65);
    if (browserName === "chromium") {
      await page.screenshot({
        path:
          width === 390
            ? "/tmp/groups160-phone.png"
            : "/tmp/groups160-desktop.png",
        fullPage: true,
      });
    }
    await first
      .getByRole("button", { name: "Reorder item", exact: true })
      .focus();
    await page.keyboard.press("ArrowDown");
    await expect(members.locator("wzc-sortable-tile").first()).toHaveAttribute(
      "item-key",
      "camera.c1",
    );
    if (width === 1100) {
      const handle = members
        .locator("wzc-sortable-tile")
        .last()
        .getByRole("button", { name: "Reorder item", exact: true });
      await handle.scrollIntoViewIfNeeded();
      const start = (await handle.boundingBox())!;
      const target = (await members
        .locator("wzc-sortable-tile")
        .first()
        .boundingBox())!;
      await page.mouse.move(
        start.x + start.width / 2,
        start.y + start.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        start.x + start.width / 2,
        target.y + target.height / 4,
        { steps: 12 },
      );
      await page.mouse.up();
      await expect(
        members.locator("wzc-sortable-tile").first(),
      ).toHaveAttribute("item-key", "camera.c2");
    }
    await panel
      .getByRole("button", { name: "Save custom group", exact: true })
      .click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as {
              administrationFixture: { calls: Record<string, unknown>[] };
            }
          ).administrationFixture.calls.find(
            (call) => call.type === "camera_optics/camera_groups/save",
          ),
        ),
      )
      .toMatchObject({
        group_id: "custom:yard",
        entity_ids:
          width === 1100
            ? ["camera.c2", "camera.c1", "camera.c0"]
            : ["camera.c1", "camera.c0", "camera.c2"],
      });
    await expect(form).toHaveCount(0);
    await panel
      .getByRole("button", { name: "Edit Doors (Frigate)", exact: true })
      .click();
    await form.getByLabel("Group name", { exact: true }).evaluate((element) => {
      (element as HTMLElement & { value: string }).value = "Entrances";
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await panel
      .getByRole("button", { name: "Save to Home NVR", exact: true })
      .click();
    await expect(
      panel.getByRole("button", {
        name: "Edit Entrances (Frigate)",
        exact: true,
      }),
    ).toBeVisible();
    await panel
      .getByRole("button", { name: "Remove Entrances (Frigate)", exact: true })
      .click();
    await expect(confirmation).toContainText(
      "This also removes the group from Frigate (Home NVR).",
    );
    await confirmation
      .getByRole("button", { name: "Remove group", exact: true })
      .click();
    await expect(
      panel.getByRole("button", {
        name: "Edit Entrances (Frigate)",
        exact: true,
      }),
    ).toHaveCount(0);
    await panel
      .getByRole("button", { name: "Add camera group", exact: true })
      .click();
    const destination = form.getByRole("combobox", {
      name: "Save destination",
      exact: true,
    });
    await expect(destination).toHaveJSProperty("value", "custom");
    await expect(destination.locator("option:checked")).toHaveText(
      "CameraOptics custom group",
    );
    await expect(destination).toBeVisible();
    await form.getByLabel("Group name", { exact: true }).fill("New group");
    await form
      .getByRole("combobox", { name: "Choose a camera to add", exact: true })
      .selectOption("camera.c3");
    await form.getByRole("button", { name: "Add camera", exact: true }).click();
    await expect(members.locator("wzc-sortable-tile")).toHaveCount(1);
    await panel
      .getByRole("button", { name: "Save custom group", exact: true })
      .click();
    await expect(
      panel.getByRole("button", { name: "Edit New group", exact: true }),
    ).toBeVisible();
    await panel
      .getByRole("button", { name: "Edit New group", exact: true })
      .click();
    await form
      .getByRole("button", { name: "Remove Camera 3 from group", exact: true })
      .click();
    await expect(members.locator("wzc-sortable-tile")).toHaveCount(0);
    await panel
      .getByRole("button", { name: "Save custom group", exact: true })
      .click();
    await expect(form).toHaveCount(0);
    expect(
      await administration.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    expect(
      requests.some((url) => /\/src\/(?:card|stage|providers)\//u.test(url)),
    ).toBe(false);
    expect(
      await page.evaluate(() => !!customElements.get("camera-optics-card")),
    ).toBe(false);
  });
