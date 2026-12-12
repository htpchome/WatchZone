import type { Page } from "@playwright/test";

// A native-card surface fixture: the app's dev harness does not load HA controls.
// Kept independent of CameraOptics tokens so comparisons catch native-style drift.
export async function installNativeCard(page: Page) {
  await page.addInitScript(() => {
    customElements.define(
      "ha-card",
      class extends HTMLElement {
        connectedCallback() {
          if (this.shadowRoot) return;
          const root = this.attachShadow({ mode: "open" });
          root.innerHTML = `<style>:host {
          display:block; box-sizing:border-box; position:relative;
          background:var(--ha-card-background,var(--card-background-color,white));
          color:var(--primary-text-color);
          backdrop-filter:var(--ha-card-backdrop-filter,none);
          border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#e0e0e0));
          border-radius:var(--ha-card-border-radius,var(--ha-border-radius-lg));
          box-shadow:var(--ha-card-box-shadow,none);
        }</style><slot></slot>`;
        }
      },
    );
  });
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
}
