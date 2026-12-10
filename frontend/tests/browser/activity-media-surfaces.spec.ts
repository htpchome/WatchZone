import { expect, test } from "@playwright/test";
import type { ActivityList } from "../../src/ui/activity-list";

test("toolbar and video actions delegate labeled bottom tooltips to Home Assistant", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const paths = [
      "/src/stage/activity/activity-calendar.ts",
      "/src/stage/activity/activity-filter.ts",
      "/src/stage/activity/activity-slideshow-toggle.ts",
      "/src/stage/activity/activity-takeover-toggle.ts",
      "/src/stage/components/ptz-panel-toggle/ptz-panel-toggle.ts",
      "/src/ui/two-way-talk/controls.ts",
    ];
    await Promise.all(paths.map((path) => import(path)));
    for (const name of [
      "activity-calendar",
      "activity-filter",
      "activity-slideshow-toggle",
      "activity-takeover-toggle",
      "ptz-panel-toggle",
      "two-way-talk-controls",
    ]) {
      document.body.append(document.createElement(`wzc-${name}`));
    }
  });
  const tooltips = page.locator("ha-tooltip");
  await expect.poll(() => tooltips.count()).toBeGreaterThan(5);
  const bindings = await tooltips.evaluateAll((elements) =>
    elements.map((tooltip) => {
      const root = tooltip.getRootNode() as ShadowRoot;
      const button = root.getElementById(tooltip.getAttribute("for") ?? "");
      return {
        placement: tooltip.getAttribute("placement"),
        text: tooltip.textContent?.trim(),
        label: button?.getAttribute("aria-label"),
        title: button?.getAttribute("title"),
        unregisteredHidden:
          customElements.get("ha-tooltip") !== undefined ||
          getComputedStyle(tooltip).display === "none",
      };
    }),
  );
  for (const binding of bindings) {
    expect(binding.placement).toBe("bottom");
    expect(binding.text).toBeTruthy();
    expect(binding.label).toBe(binding.text);
    expect(binding.title).toBeNull();
    expect(binding.unregisteredHidden).toBe(true);
  }
});

test("activity thumbnails retain a camera surface during loading and after failure", async ({
  page,
}) => {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/pending-thumbnail.svg", async (route) => {
    await pending;
    await route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><path fill="red" d="M0 0h160v90H0z"/></svg>',
    });
  });
  await page.route("**/missing-thumbnail.svg", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const path = "/src/ui/activity-list/index.ts";
    await import(path);
    const list = document.createElement("wzc-activity-list") as ActivityList;
    list.id = "thumbnail-fixture";
    list.style.cssText =
      "display:block;width:600px;height:200px;position:fixed;inset:0;z-index:1000";
    list.items = [
      {
        id: "loading",
        revision: "1",
        cameraLabel: "Hall",
        startTime: Date.now() / 1000,
        endTime: null,
        thumbnailUrl: "/pending-thumbnail.svg",
        snapshotUrl: null,
        clipUrl: null,
        objectLabels: [],
        zones: [],
        playable: true,
        playbackSources: [],
        preferredTransport: "hls",
      },
    ];
    const themePath = "/src/styles/theme-tokens.ts";
    const { themeTokens } = await import(themePath);
    const host = document.createElement("div");
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = themeTokens.cssText;
    root.append(style, list);
    document.body.append(host);
    await list.updateComplete;
  });
  const list = page.locator("#thumbnail-fixture");
  await expect(list.locator(".placeholder svg")).toBeVisible();
  await expect(list.locator(".thumbnail")).toBeHidden();
  release();
  await expect(list.locator(".thumbnail")).toBeVisible();
  await list.evaluate((element) => {
    const list = element as ActivityList;
    list.items = [
      {
        ...list.items[0]!,
        revision: "2",
        thumbnailUrl: "/missing-thumbnail.svg",
      },
    ];
  });
  await expect(list.locator(".thumbnail")).toHaveCount(0);
  await expect(list.locator(".placeholder svg")).toBeVisible();
});
