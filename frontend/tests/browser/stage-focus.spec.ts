import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";
test("structural Stage autofocus does not paint a viewport-sized focus ring", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari",
    }),
  );
  await installRecordings(page, {
    dark: false,
    phone: true,
    phonePlatform: "iOS",
  });
  const card = page.locator("camera-optics-card");
  const dialog = card.locator(".companion-stage-dialog");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(card.locator(".stage-grid")).toHaveAttribute(
    "data-stage-variant",
    "default",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dialog).toHaveCSS("outline-style", "none");
  await expect(card.locator(".stage-grid")).toHaveAttribute(
    "data-stage-variant",
    "phone",
  );
  await expect(dialog).toHaveCSS("outline-style", "none");
  // A structural focus target must not remove child keyboard focus styling.
  await page.keyboard.press("Tab");
  const tab = card
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "All", exact: true });
  await tab.focus();
  await expect(tab).toBeFocused();
});
