import { expect, test } from "@playwright/test";
import { installPreview } from "./preview-fixture";

test("Preview hover reveals only its source badge and uses one top-right badge for connecting", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const tile = page.locator(
    'wzc-preview-tile[data-entity-id="camera.preview_1"]',
  );
  const picture = tile.locator(".picture");
  const badge = tile.locator("wzc-camera-live .source-indicator");
  await expect(tile).toBeInViewport();
  await expect(badge).toHaveAttribute("aria-hidden", "true");
  await tile.hover();
  await expect(badge).toHaveAttribute("aria-hidden", "false");
  await expect(badge).toHaveText("Snapshot");
  expect(
    await tile
      .locator(".open-camera")
      .evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe("rgba(0, 0, 0, 0)");
  const corner = async () => {
    const [image, status] = await Promise.all([
      picture.boundingBox(),
      badge.boundingBox(),
    ]);
    expect(
      Math.abs(status!.x + status!.width - (image!.x + image!.width - 8)),
    ).toBeLessThan(1);
    expect(Math.abs(status!.y - image!.y - 8)).toBeLessThan(1);
  };
  await corner();
  await tile.locator("wzc-camera-live").evaluate(async (element) => {
    const presentation = element as HTMLElement & {
      available: boolean;
      idleSourceLabel?: string;
      updateComplete: Promise<boolean>;
    };
    const before = presentation.shadowRoot!.querySelector(".source-indicator");
    presentation.available = true;
    await presentation.updateComplete;
    if (presentation.shadowRoot!.querySelector(".source-indicator") !== before)
      throw new Error("Source and Connecting must reuse one badge");
  });
  await expect(badge).toContainText("Connecting");
  await expect(badge).toHaveAttribute("aria-hidden", "false");
  await corner();
});

test("Preview activity outline includes its compact metadata without changing tile geometry", async ({
  page,
}) => {
  await installPreview(page, 1100);
  const tile = page.locator(
    'wzc-preview-tile[data-entity-id="camera.preview_3"]',
  );
  const before = await tile.boundingBox();
  expect((await tile.locator(".metadata").boundingBox())!.height).toBe(36);
  await page.evaluate(() => {
    const fixture = (
      window as unknown as {
        previewFixture: {
          activity: Map<string, (notification: unknown) => void>;
        };
      }
    ).previewFixture;
    fixture.activity.get("camera.preview_3:reviews")?.({
      cameraName: "preview_3",
      classification: "alert",
      id: "outline-review",
      phase: "new",
      topic: "reviews",
    });
  });
  await expect(tile.locator(".tile")).toHaveClass(/alert/);
  const outline = await tile.locator(".tile").evaluate((element) => {
    const style = getComputedStyle(element, "::after");
    return {
      top: style.top,
      bottom: style.bottom,
      left: style.left,
      right: style.right,
      border: style.borderTopColor,
      radius: style.borderTopLeftRadius,
    };
  });
  expect(outline).toMatchObject({
    top: "0px",
    bottom: "0px",
    left: "0px",
    right: "0px",
    border: "rgb(219, 68, 55)",
  });
  const after = await tile.boundingBox();
  expect(after).toEqual(before);
  expect((await tile.locator(".metadata").boundingBox())!.height).toBe(36);
});

for (const phone of [false, true])
  test(`Preview corners and shadows have independent true defaults (${phone ? "phone" : "standard"})`, async ({
    page,
  }) => {
    await installPreview(page, phone ? 390 : 1100, phone);
    const preview = page.locator("wzc-camera-preview");
    const grid = preview.locator(".tiles");
    const tile = preview.locator("wzc-preview-tile").first();
    await tile.evaluate((element) =>
      element.setAttribute("data-original-preview-tile", "yes"),
    );
    const paint = () =>
      tile.locator(".tile").evaluate((element) => ({
        radius: parseFloat(getComputedStyle(element).borderTopLeftRadius),
        shadow: getComputedStyle(element).boxShadow,
      }));
    await expect(grid).not.toHaveClass(/square|no-shadows/);
    expect((await paint()).radius).toBeGreaterThan(0);
    expect((await paint()).shadow).not.toBe("none");
    await page.locator("camera-optics-card").evaluate((element, phone) => {
      const fixture = (
        window as unknown as {
          previewFixture: { config: Record<string, unknown> };
        }
      ).previewFixture;
      const suffix = phone ? "_phone" : "";
      fixture.config = {
        ...fixture.config,
        [`camera_rounded_corners${suffix}`]: false,
        [`camera_shadows${suffix}`]: false,
      };
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        fixture.config,
      );
    }, phone);
    await expect(grid).not.toHaveClass(/square|no-shadows/);
    expect((await paint()).radius).toBeGreaterThan(0);
    expect((await paint()).shadow).not.toBe("none");
    await page.locator("camera-optics-card").evaluate((element, phone) => {
      const fixture = (
        window as unknown as {
          previewFixture: { config: Record<string, unknown> };
        }
      ).previewFixture;
      const suffix = phone ? "_phone" : "";
      fixture.config = {
        ...fixture.config,
        [`preview_camera_rounded_corners${suffix}`]: false,
        [`preview_camera_shadows${suffix}`]: false,
      };
      (element as HTMLElement & { setConfig(config: unknown): void }).setConfig(
        fixture.config,
      );
    }, phone);
    await expect(grid).toHaveClass(/square/);
    await expect(grid).toHaveClass(/no-shadows/);
    expect(await paint()).toEqual({ radius: 0, shadow: "none" });
    await expect(tile).toHaveAttribute("data-original-preview-tile", "yes");
  });
