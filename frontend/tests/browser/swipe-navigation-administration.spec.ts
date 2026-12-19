import { expect, test } from "@playwright/test";
import { openAdministration } from "./administration-fixture";

test("swipe settings load on demand and save the selected dashboard and subview", async ({
  page,
}) => {
  const panel = await openAdministration(page, 390, [], [], {
    dashboards: [
      {
        dashboard_path: "security",
        title: "Security",
        enabled: false,
        require_admin: false,
        available: true,
        view_ids: [],
        views: [
          {
            id: "path:front",
            title: "Front",
            path: "/security/front",
            subview: false,
            has_camera_optics: true,
            has_preview: true,
          },
          {
            id: "path:detail",
            title: "Detail",
            path: "/security/detail",
            subview: true,
          },
        ],
      },
      {
        dashboard_path: "energy",
        title: "Energy",
        enabled: false,
        require_admin: false,
        available: false,
        view_ids: [],
        views: [],
      },
    ],
    missing_dashboards: {},
  });
  const calls = () =>
    page.evaluate(() =>
      (
        window as unknown as {
          administrationFixture: { calls: Record<string, unknown>[] };
        }
      ).administrationFixture.calls.filter((message) =>
        String(message.type).includes("/swipe_navigation/"),
      ),
    );
  expect(await calls()).toEqual([]);
  const swipe = page.getByRole("tab", { name: "Swipe Navigation" });
  await swipe.click();
  await page.getByText("Security", { exact: true }).click();
  const group = page.getByRole("group", { name: "Security" });
  const enable = group.getByRole("checkbox", {
    name: "Enable swipe navigation",
  });
  await expect(enable).toBeEnabled();
  const mouse = group.getByRole("checkbox", { name: "Allow mouse swipes" });
  const transition = group.getByRole("combobox", { name: "Page transition" });
  await expect(mouse).toBeDisabled();
  await expect(transition).toBeDisabled();
  await enable.check();
  await expect(transition).toHaveValue("instant");
  await transition.selectOption("fade");
  await expect(mouse).not.toBeChecked();
  await mouse.check();
  const front = group.getByRole("checkbox", { name: "Front CameraOptics" });
  const preview = group.getByRole("checkbox", {
    name: "Include CameraOptics Preview Page for Front",
  });
  const frontBox = (await front.boundingBox())!;
  const previewBox = (await preview.boundingBox())!;
  expect(previewBox.x).toBeGreaterThan(frontBox.x + frontBox.width);
  expect(previewBox.y).toBeCloseTo(frontBox.y, 0);
  await expect(preview).toBeDisabled();
  await front.check();
  await expect(preview).toBeChecked();
  await preview.uncheck();
  await group.getByRole("checkbox", { name: "Detail (subview)" }).check();

  await page.getByRole("tab", { name: "Preloaded Cameras" }).click();
  await expect(enable).toBeHidden();
  await swipe.click();
  await expect(enable).toBeChecked();
  await expect(transition).toHaveValue("fade");
  await expect(preview).not.toBeChecked();
  await transition.selectOption("slide");
  const save = group.getByRole("button", { name: "Save", exact: true });
  await page.evaluate(() => {
    (
      window as unknown as {
        administrationFixture: { fail: boolean };
      }
    ).administrationFixture.fail = true;
  });
  await save.click();
  await expect(page.getByRole("alert")).toContainText(
    "Unable to save swipe settings",
  );
  await expect(
    group.getByRole("checkbox", { name: "Detail (subview)" }),
  ).toBeChecked();
  await page.evaluate(() => {
    (
      window as unknown as {
        administrationFixture: { fail: boolean };
      }
    ).administrationFixture.fail = false;
  });
  await save.click();
  await expect(page.getByText("Swipe settings saved.")).toBeVisible();
  await expect(save).toBeDisabled();
  expect((await calls()).at(-1)).toMatchObject({
    type: "camera_optics/swipe_navigation/save",
    dashboard_path: "security",
    enabled: true,
    mouse_swipe: true,
    transition: "slide",
    view_ids: ["path:front", "path:detail"],
    excluded_preview_view_ids: ["path:front"],
  });
  await page.getByText("Energy", { exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Energy" }).getByRole("combobox"),
  ).toHaveValue("instant");
  await expect(
    page
      .getByRole("group", { name: "Energy" })
      .getByRole("checkbox", { name: "Enable swipe navigation" }),
  ).toBeDisabled();
  expect(
    await panel.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
});
