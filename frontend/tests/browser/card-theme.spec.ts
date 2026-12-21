import { expect, test } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

import { installNativeCard } from "./native-card-fixture";

const themes: Record<string, Record<string, string>> = {
  "native defaults": {},
  "custom light": {
    "--ha-card-background": "rgb(245, 232, 210)",
    "--ha-card-border-width": "2px",
    "--ha-card-border-color": "rgb(35, 75, 95)",
    "--ha-card-border-radius": "23px",
    "--ha-card-backdrop-filter": "blur(2px)",
    "--ha-card-box-shadow": "rgb(15, 25, 35) 0px 5px 11px 2px",
  },
  "custom dark": {
    "--ha-card-background": "rgb(25, 28, 35)",
    "--primary-text-color": "rgb(215, 220, 225)",
    "--ha-card-border-width": "0px",
    "--ha-card-border-radius": "17px",
    "--ha-card-box-shadow": "rgb(2, 3, 4) 1px 3px 9px",
    "color-scheme": "dark",
  },
  "explicit theme none": {
    "--ha-card-box-shadow": "none",
    "--divider-color": "rgb(170, 180, 190)",
  },
};

for (const [name, theme] of Object.entries(themes)) {
  test(`main card preserves native ${name} styling across shadow toggles`, async ({
    page,
  }) => {
    await installNativeCard(page);
    const result = await page
      .locator("camera-optics-card")
      .evaluate(async (element, theme) => {
        const card = element as HTMLElement & {
          setConfig(value: unknown): void;
          updateComplete: Promise<boolean>;
        };
        const parent = document.createElement("div");
        parent.style.cssText =
          "display:grid;grid-template-columns:400px 400px;gap:16px;--ha-border-radius-lg:12px;--primary-text-color:rgb(32,33,34);--primary-background-color:rgb(15,16,17);--ha-color-text-primary:rgb(100,110,120)";
        for (const [key, value] of Object.entries(theme))
          parent.style.setProperty(key, value);
        const reference = document.createElement("ha-card");
        reference.textContent = "Native card";
        reference.style.minHeight = "180px";
        parent.append(reference, card);
        document.body.replaceChildren(parent);
        const configure = async (shadows: boolean) => {
          card.setConfig({
            type: "custom:camera-optics-card",
            stage_type: "camera_only",
            outer_shadows: shadows,
            outer_padding: false,
          });
          await card.updateComplete;
        };
        const properties = [
          "background-color",
          "background-image",
          "backdrop-filter",
          "color",
          "border-top-width",
          "border-top-style",
          "border-top-color",
          "border-top-left-radius",
          "border-bottom-right-radius",
        ];
        const surface = (el: Element) => {
          const style = getComputedStyle(el);
          return Object.fromEntries(
            properties.map((key) => [key, style.getPropertyValue(key)]),
          );
        };
        await configure(false);
        const frame = card.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
        const before = {
          surface: surface(frame),
          shadow: getComputedStyle(frame).boxShadow,
        };
        const node = frame;
        await configure(true);
        const probe = document.createElement("div");
        probe.style.boxShadow = "var(--wzc-shadow-medium)";
        frame.append(probe);
        const fallback = getComputedStyle(probe).boxShadow;
        probe.remove();
        const enabled = {
          surface: surface(frame),
          shadow: getComputedStyle(frame).boxShadow,
        };
        await configure(false);
        return {
          native: surface(reference),
          nativeShadow: getComputedStyle(reference).boxShadow,
          before,
          enabled,
          after: {
            surface: surface(frame),
            shadow: getComputedStyle(frame).boxShadow,
          },
          fallback,
          retained: card.shadowRoot!.querySelector("ha-card") === node,
          hostShadow: getComputedStyle(card).boxShadow,
          nativeShadowOverride: card.style.getPropertyValue(
            "--ha-card-box-shadow",
          ),
        };
      }, theme);
    expect(result.before.surface).toEqual(result.native);
    expect(result.before.shadow).toBe(result.nativeShadow);
    expect(result.enabled.surface).toEqual(result.native);
    expect(result.enabled.shadow).toBe(
      theme["--ha-card-box-shadow"] ? result.nativeShadow : result.fallback,
    );
    expect(result.after).toEqual(result.before);
    expect(result.hostShadow).toBe("none");
    expect(result.nativeShadowOverride).toBe("");
    expect(result.retained).toBe(true);
  });
}

test("host inline theme values and local ha-card shadows remain authoritative", async ({
  page,
}) => {
  await installNativeCard(page);
  const result = await page
    .locator("camera-optics-card")
    .evaluate(async (el) => {
      const card = el as HTMLElement & {
        setConfig(value: unknown): void;
        updateComplete: Promise<boolean>;
      };
      card.style.setProperty("--ha-card-border-radius", "26px");
      card.style.setProperty(
        "--ha-card-box-shadow",
        "rgb(12, 34, 56) 0px 3px 7px",
      );
      const before = card.style.cssText;
      for (const outer_shadows of [false, true, false]) {
        card.setConfig({ type: "custom:camera-optics-card", outer_shadows });
        await card.updateComplete;
      }
      const frame = card.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
      const inherited = getComputedStyle(frame).boxShadow;
      frame.style.setProperty(
        "--ha-card-box-shadow",
        "rgb(45, 67, 89) 0px 6px 13px",
      );
      const localOff = getComputedStyle(frame).boxShadow;
      card.setConfig({
        type: "custom:camera-optics-card",
        outer_shadows: true,
      });
      await card.updateComplete;
      return {
        before,
        after: card.style.cssText,
        radius: getComputedStyle(frame).borderRadius,
        inherited,
        localOff,
        localOn: getComputedStyle(frame).boxShadow,
      };
    });
  expect(result.after).toBe(result.before);
  expect(result.radius).toBe("26px");
  expect(result.inherited).toContain("rgb(12, 34, 56)");
  expect(result.localOff).toContain("rgb(45, 67, 89)");
  expect(result.localOn).toBe(result.localOff);
});

test("enabled card padding follows Home Assistant spacing at narrow and wide widths", async ({
  page,
}) => {
  await installNativeCard(page);
  await page.setViewportSize({ width: 1400, height: 800 });
  const card = page.locator("camera-optics-card");
  const frame = card.locator("ha-card").first();
  await expect(frame).toHaveCSS("padding", "16px");
  for (const width of ["320px", "1100px"]) {
    await card.evaluate((element, width) => {
      element.style.inlineSize = width;
      element.style.setProperty("--ha-space-4", "12px");
    }, width);
    await expect(frame).toHaveCSS("padding", "12px");
  }
  await card.evaluate(async (element) => {
    const card = element as HTMLElement & {
      setConfig(value: unknown): void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      outer_padding: false,
    });
    await card.updateComplete;
  });
  await expect(frame).toHaveCSS("padding", "0px");
});

test("a native card border fits inside the allocated viewport and survives shadow toggling", async ({
  page,
}) => {
  await installNativeCard(page);
  await page.setViewportSize({ width: 1100, height: 1400 });
  await installRecordings(page, { dark: false });
  await page.locator("camera-optics-card").evaluate(async (el) => {
    const card = el as HTMLElement & {
      setConfig(value: unknown): void;
      updateComplete: Promise<boolean>;
    };
    card.style.setProperty("--ha-card-border-width", "3px");
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "fit_viewport",
      outer_shadows: false,
      cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
    });
    await card.updateComplete;
  });
  const frame = page.locator("camera-optics-card ha-card").first();
  await expect(frame).toHaveCSS("border-top-width", "3px");
  await expect(page.locator("wzc-recording-hourly")).toBeVisible();
  await expect
    .poll(async () => {
      const box = (await frame.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  const before = (await frame.boundingBox())!;
  await page.locator("camera-optics-card").evaluate(async (el) => {
    const card = el as HTMLElement & {
      setConfig(value: unknown): void;
      updateComplete: Promise<boolean>;
    };
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "fit_viewport",
      outer_shadows: true,
      cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
    });
    await card.updateComplete;
  });
  await expect(frame).toHaveCSS("border-top-width", "3px");
  const after = (await frame.boundingBox())!;
  expect(after.width).toBeCloseTo(before.width, 1);
  expect(after.height).toBeCloseTo(before.height, 1);
});

for (const [device, platform, userAgent, mobile, borderWidth] of [
  ["iPhone", "iOS", "Mozilla/5.0 (iPhone) Mobile Safari", true, "0px"],
  [
    "Android phone",
    "Android",
    "Mozilla/5.0 (Android) Mobile Chrome",
    true,
    "0px",
  ],
  ["iPad", "iOS", "Mozilla/5.0 (iPad) Mobile Safari", false, "3px"],
] as const) {
  test(`uses the correct outer card border on ${device} across rotation`, async ({
    page,
  }) => {
    await page.addInitScript(
      ({ platform, userAgent, mobile }) => {
        Object.defineProperties(navigator, {
          userAgent: { value: userAgent },
          userAgentData: { value: { platform, mobile } },
          maxTouchPoints: { value: 5 },
        });
      },
      { platform, userAgent, mobile },
    );
    await installNativeCard(page);
    const card = page.locator("camera-optics-card");
    const frame = card.locator("ha-card").first();
    await card.evaluate((element) => {
      element.style.setProperty("--ha-card-border-width", "3px");
    });
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(frame).toHaveCSS("border-top-width", borderWidth);
      await expect(frame).toHaveCSS("border-right-width", borderWidth);
    }
  });
}
