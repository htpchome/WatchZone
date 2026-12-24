import { expect, test, type Locator } from "@playwright/test";
import { installPreview } from "./preview-fixture";
import type { CameraNavigationModule } from "../../src/stage/modules/camera-navigation/camera-navigation";

async function selectCameraTab(
  bar: Locator,
  name: string,
  direction: "next" | "previous",
) {
  const tab = bar.getByRole("tab", { name, exact: true });
  const page = bar.locator(`.${direction} .overflow-control`);
  await expect(tab.or(page).first()).toBeVisible();
  if (!(await tab.isVisible())) await page.click();
  await tab.click();
}

for (const phone of [false, true]) {
  test(`five navigation instances share grouping, names, selection and actions (${phone ? "phone" : "desktop"})`, async ({
    page,
  }) => {
    await installPreview(page, phone ? 390 : 1100, phone);
    const tile = page
      .locator("wzc-camera-preview")
      .getByRole("button", { name: "Camera 3", exact: true });
    await expect(page.locator("wzc-camera-navigation")).toHaveCount(0);
    await tile.click();
    await expect(page.locator("wzc-camera")).toBeVisible();
    const original = page.locator("wzc-camera-navigation").first();
    const previewNames = await original
      .locator(".measurement-item")
      .allTextContents();
    expect(previewNames.map((name) => name.trim())).toEqual([
      "All",
      "Group A/B",
      ...Array.from({ length: 6 }, (_, i) => `Camera ${i + 3}`),
    ]);
    await original.evaluate((element) => {
      const source = element as CameraNavigationModule;
      for (let index = 0; index < 4; index++) {
        const navigation = document.createElement(
          "wzc-camera-navigation",
        ) as CameraNavigationModule;
        navigation.cameraSelection = source.cameraSelection;
        navigation.stageNavigation = source.stageNavigation;
        navigation.targetModuleId = source.targetModuleId;
        navigation.localize = source.localize;
        navigation.dataset.testNavigation = "true";
        document.body.append(navigation);
      }
    });
    const bars = page.locator("wzc-camera-navigation");
    await expect(bars).toHaveCount(5);
    for (let index = 0; index < 5; index++) {
      await selectCameraTab(
        bars.nth(index),
        index % 2 ? "Camera 3" : "Group A/B",
        index % 2 ? "next" : "previous",
      );
      for (let other = 0; other < 5; other++) {
        await expect(bars.nth(other).locator(".measurement-item")).toHaveText(
          previewNames,
        );
        await expect(
          bars.nth(other).getByRole("tab", {
            name: index % 2 ? "Camera 3" : "Group A/B",
            exact: true,
          }),
        ).toHaveAttribute("aria-selected", "true");
      }
    }
    await page
      .locator('[data-test-navigation="true"]')
      .evaluateAll((elements) =>
        elements.forEach((element) => element.remove()),
      );
    await selectCameraTab(original, "All", "previous");
    await expect(page.locator("wzc-camera-preview")).toBeVisible();
    await expect(original).toHaveCount(0);
    await tile.click();
    await selectCameraTab(original, "Group A/B", "previous");
    await expect(page.locator("wzc-camera")).toBeVisible();
    await expect(
      original.getByRole("tab", { name: "Group A/B", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    if (!phone)
      await expect(
        page.locator("wzc-camera-group-view").first(),
      ).toHaveJSProperty("mode", "combined");
  });
}

test("Preview uses the shared confirmed-missing status instead of Connecting", async ({
  page,
}) => {
  await installPreview(page, 1100, false, 900, { missingFirst: true });
  const tile = page.locator("wzc-preview-tile").first();
  await expect(
    tile.getByText("Camera not found in Home Assistant.", { exact: true }),
  ).toBeVisible();
  await expect(tile.getByText("Connecting…", { exact: true })).toHaveCount(0);
});

test("removed-camera names remain identical across Preview and Full Stage", async ({
  page,
}) => {
  await installPreview(page, 1100);
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & {
      hass: import("../../src/core/home-assistant").HomeAssistant;
      setConfig(config: unknown): void;
    };
    const fixture = (
      window as unknown as {
        previewFixture: {
          hass: import("../../src/core/home-assistant").HomeAssistant;
          config: { cameras: { entity_id: string; title: string }[] };
        };
      }
    ).previewFixture;
    fixture.config = {
      ...fixture.config,
      cameras: fixture.config.cameras.map((camera) =>
        camera.entity_id === "camera.preview_8"
          ? { ...camera, title: "" }
          : camera,
      ),
    };
    fixture.hass = {
      ...fixture.hass,
      states: {
        ...fixture.hass.states,
        "camera.preview_8": {
          entity_id: "camera.preview_8",
          state: "streaming",
          attributes: { friendly_name: "Porch Doorbell Fluent" },
        },
      },
    };
    card.hass = fixture.hass;
    card.setConfig(fixture.config);
  });
  const preview = page.locator("wzc-camera-preview");
  const tile = preview.getByRole("button", {
    name: "Porch Doorbell Fluent",
    exact: true,
  });
  await expect(tile).toBeVisible();
  await preview.getByRole("button", { name: "Camera 3", exact: true }).click();
  const navigation = page.locator("wzc-camera-navigation");
  const name = navigation.locator(
    '.measurement-item[data-value="camera.preview_8"]',
  );
  await expect(name).toHaveText("Porch Doorbell Fluent");
  await page.locator("camera-optics-card").evaluate((element) => {
    const card = element as HTMLElement & {
      hass: import("../../src/core/home-assistant").HomeAssistant;
    };
    const fixture = (
      window as unknown as {
        previewFixture: {
          hass: import("../../src/core/home-assistant").HomeAssistant;
        };
      }
    ).previewFixture;
    const states = { ...fixture.hass.states };
    delete states["camera.preview_8"];
    fixture.hass = { ...fixture.hass, states };
    card.hass = fixture.hass;
  });
  await navigation.getByRole("tab", { name: "Camera 3", exact: true }).click();
  await expect(page.locator("wzc-camera")).toBeVisible();
  await expect(name).toHaveText("Porch Doorbell Fluent");
  await navigation.getByRole("tab", { name: "All", exact: true }).click();
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
  await expect(tile).toBeVisible();
});
