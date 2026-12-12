import { expect, test } from "@playwright/test";

import { installRecordings } from "./recording-history-fixture";

for (const tag of [
  "wzc-activity-slideshow-toggle",
  "wzc-activity-takeover-toggle",
]) {
  test(`${tag} distinguishes inactive hover, active state and just-switched-off state`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 900 });
    await installRecordings(page, { dark: false, takeover: false });
    const button = page.locator(`wzc-toolbar ${tag} button`);
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await page.mouse.move(0, 899);
    const inactive = await button.evaluate((el) => getComputedStyle(el).color);
    await button.hover();
    await expect(button).not.toHaveCSS("color", inactive);
    const highlighted = await button.evaluate(
      (el) => getComputedStyle(el).color,
    );
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toHaveCSS("color", highlighted);
    await page.mouse.move(0, 899);
    await expect(button).toHaveCSS("color", highlighted);
    await button.hover();
    await expect(button).toHaveCSS("color", highlighted);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(button).toHaveCSS("color", inactive);
    // Movement within the same target must not reapply hover after switching off.
    await button.hover({ position: { x: 10, y: 10 } });
    await expect(button).toHaveCSS("color", inactive);
    await page.mouse.move(0, 899);
    await expect(button).toHaveCSS("color", inactive);
    await button.hover();
    await expect(button).toHaveCSS("color", highlighted);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(0, 899);
    await button.focus();
    await page.keyboard.press("Space");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await expect(button).toHaveCSS("color", inactive);
    await button.hover();
    await expect(button).toHaveCSS("color", highlighted);
  });
}
