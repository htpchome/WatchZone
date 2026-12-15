import { expect, test } from "@playwright/test";

for (const reduced of [false, true]) {
  test(`connecting pills rotate after badge rendering (reduced motion: ${reduced})`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await page.goto("/");
    await page.waitForFunction(() => customElements.get("camera-optics-card"));
    await page.evaluate(async () => {
      const litPath = "/node_modules/lit/index.js";
      const controllerPath = "/src/ui/media-source-status.controller.ts";
      const stylesPath = "/src/ui/media-source-status.styles.ts";
      const localePath = "/src/core/localization.ts";
      const { LitElement, html } = (await import(
        litPath
      )) as typeof import("lit");
      const { MediaSourceStatusController } = await import(controllerPath);
      const { mediaSourceStatusStyles } = await import(stylesPath);
      const { englishLocalize } = await import(localePath);
      class TestStatus extends LitElement {
        static properties = { connecting: { type: Boolean } };
        static styles = mediaSourceStatusStyles;
        connecting = true;
        status = new MediaSourceStatusController(this);
        render() {
          return html`${this.status.render({ label: "MSE", connecting: this.connecting }, true, englishLocalize)}`;
        }
      }
      customElements.define("test-source-spinner", TestStatus);
      document.body.replaceChildren(
        document.createElement("test-source-spinner"),
      );
    });
    const spinner = page.locator(".connection-spinner");
    await expect(spinner).toBeVisible();
    await expect
      .poll(() =>
        spinner.evaluate(
          (node) =>
            node
              .getAnimations()
              .filter((animation) => animation.playState === "running").length,
        ),
      )
      .toBe(reduced ? 0 : 1);
    if (!reduced) {
      const before = await spinner.evaluate(
        (node) => getComputedStyle(node).transform,
      );
      await expect
        .poll(() =>
          spinner.evaluate((node) => getComputedStyle(node).transform),
        )
        .not.toBe(before);
    }
    await page.locator("test-source-spinner").evaluate((node) => {
      (node as HTMLElement & { connecting: boolean }).connecting = false;
    });
    await expect(spinner).toHaveCount(0);
    await page.locator("test-source-spinner").evaluate((node) => {
      (node as HTMLElement & { connecting: boolean }).connecting = true;
    });
    await expect
      .poll(() =>
        spinner.evaluate(
          (node) =>
            node
              .getAnimations()
              .filter((animation) => animation.playState === "running").length,
        ),
      )
      .toBe(reduced ? 0 : 1);
    await spinner.evaluate((node) => {
      Object.assign(window, { oldSpinner: node });
    });
    await page.locator("test-source-spinner").evaluate((node) => node.remove());
    expect(
      await page.evaluate(
        () =>
          (
            window as unknown as { oldSpinner: HTMLElement }
          ).oldSpinner.getAnimations().length,
      ),
    ).toBe(0);
  });
}
