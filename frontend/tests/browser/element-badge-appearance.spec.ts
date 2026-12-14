import { expect, test } from "@playwright/test";

test("native badge public hooks scale circle and text and restore theme colors", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const themePath = "/src/styles/theme-tokens.ts";
    const { themeTokens } = await import(themePath);
    class BadgeFixture extends HTMLElement {
      setConfig() {}
      constructor() {
        super();
        // Match HA's nested badge hooks: state-badge assigns a domain palette alias
        // before ha-label-badge consumes it. No production shadow access is used.
        const root = this.attachShadow({ mode: "open" });
        root.innerHTML = `<style>
          :host{display:inline-block}
          .state{--ha-label-badge-color:var(--label-badge-red)}
          .circle{width:var(--ha-label-badge-size,2.5em);height:var(--ha-label-badge-size,2.5em);line-height:var(--ha-label-badge-size,2.5em);font-size:var(--ha-label-badge-font-size,1.5em);border:.1em solid var(--ha-label-badge-color);border-radius:50%;color:var(--label-badge-text-color);background:var(--label-badge-background-color);text-align:center}
          .unit{font-size:.5em;color:var(--ha-label-badge-label-color);background:var(--ha-label-badge-color)}
          .title{font-size:var(--ha-label-badge-title-font-size,.9em)}
        </style><div class="state"><div class="circle">52.0<div class="unit">°F</div></div><div class="title">Hall temperature</div></div>`;
      }
    }
    customElements.define("test-native-badge", BadgeFixture);
    const host = document.createElement("div");
    host.id = "badge-host";
    host.style.cssText =
      "font-size:15px;color:rgb(12,13,14);--label-badge-background-color:rgb(250,251,252);--label-badge-text-color:rgb(30,31,32);--label-badge-red:rgb(220,40,30);--ha-label-badge-label-color:rgb(255,255,255)";
    const theme = document.createElement("style");
    theme.textContent = themeTokens.cssText.replaceAll(":host", "#badge-host");
    document.head.append(theme);
    host.append(document.createElement("test-native-badge"));
    const peer = document.createElement("div");
    peer.id = "overlay-peer";
    peer.style.cssText =
      "background:var(--wzc-media-overlay-background);color:var(--wzc-media-overlay-color);border:1px solid var(--wzc-media-overlay-border-color)";
    host.append(peer);
    document.body.append(host);
  });
  const badge = page.locator("test-native-badge");
  const circle = badge.locator(".circle");
  const title = badge.locator(".title");
  const unit = badge.locator(".unit");
  for (const [size, diameter, titleSize] of [
    ["small", 28.125, 6.75],
    ["medium", 42.1875, 10.125],
    ["large", 56.25, 13.5],
  ] as const) {
    await badge.evaluate(async (element, size) => {
      const bridgePath =
        "/src/ui/home-assistant-elements/home-assistant-bridge.ts";
      const { applyElementAppearance } = await import(bridgePath);
      applyElementAppearance(
        element as never,
        {},
        { id: "badge", type: "state-badge", style: {}, badge_size: size },
      );
    }, size);
    const geometry = await circle.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        width: Number.parseFloat(style.width),
        height: Number.parseFloat(style.height),
      };
    });
    expect(geometry.width).toBeCloseTo(diameter, 1);
    expect(geometry.height).toBeCloseTo(diameter, 1);
    await expect(title).toHaveCSS("font-size", `${titleSize}px`);
    const overlay = await page.locator("#overlay-peer").evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        background: style.backgroundColor,
        color: style.color,
        border: style.borderColor,
      };
    });
    await expect(circle).toHaveCSS("background-color", overlay.background);
    await expect(circle).toHaveCSS("color", overlay.color);
    await expect(circle).toHaveCSS("border-color", overlay.border);
    await expect(title).toHaveCSS("color", overlay.color);
    await expect(unit).toHaveCSS("color", overlay.color);
  }
  await badge.evaluate(async (element) => {
    const bridgePath =
      "/src/ui/home-assistant-elements/home-assistant-bridge.ts";
    const { applyElementAppearance } = await import(bridgePath);
    applyElementAppearance(
      element as never,
      {},
      {
        id: "badge",
        type: "state-badge",
        style: {},
        badge_size: "medium",
        badge_theme: true,
      },
    );
  });
  await expect(circle).toHaveCSS("background-color", "rgb(250, 251, 252)");
  await expect(circle).toHaveCSS("color", "rgb(30, 31, 32)");
  await expect(circle).toHaveCSS("border-color", "rgb(220, 40, 30)");
  await expect(title).toHaveCSS("color", "rgb(12, 13, 14)");
  await page.locator("#badge-host").evaluate((element) => {
    const host = element as HTMLElement;
    host.style.fontSize = "20px";
    host.style.color = "rgb(240,241,242)";
    host.style.setProperty("--label-badge-background-color", "rgb(20,21,22)");
  });
  await expect(circle).toHaveCSS("width", "56.25px");
  await expect(title).toHaveCSS("font-size", "13.5px");
  await expect(title).toHaveCSS("color", "rgb(240, 241, 242)");
  await expect(circle).toHaveCSS("background-color", "rgb(20, 21, 22)");
});
