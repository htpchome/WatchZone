import { expect, test, type Page } from "@playwright/test";

test.use({ hasTouch: true });

async function install(page: Page, presets: string[]) {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/");
  await page.evaluate(async (presets) => {
    const contextPath = "/src/stage/camera-session-context.ts";
    const ptzPath = "/src/stage/components/ptz/ptz.ts";
    const tokensPath = "/src/styles/theme-tokens.ts";
    const [{ CameraSessionContext }, { themeTokens }] = await Promise.all([
      import(contextPath),
      import(tokensPath),
      import(ptzPath),
    ]);
    const host = document.createElement("div");
    host.id = "fixture";
    host.style.cssText =
      "position:fixed;left:20px;top:20px;width:1100px;height:600px;container-type:inline-size;background:#333;overflow:hidden";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent =
      themeTokens.cssText +
      "wzc-ptz { position:absolute;right:24px;bottom:10px; }";
    const context = new CameraSessionContext();
    const calls: unknown[] = [];
    const backgroundEvents: string[] = [];
    for (const type of ["pointerdown", "click", "dblclick"])
      host.addEventListener(type, () => backgroundEvents.push(type));
    let holds = 0;
    Object.assign(window, {
      ptzBackgroundEvents: backgroundEvents,
      ptzCalls: calls,
      ptzHolds: () => holds,
    });
    const ptz = document.createElement("wzc-ptz") as HTMLElement & {
      cameraSession: unknown;
      cameras: unknown;
      api: unknown;
    };
    ptz.cameraSession = context;
    ptz.cameras = [{ entityId: "camera.front", provider: "home_assistant" }];
    ptz.api = {
      identity: {},
      callWS: async (message: { type: string }) => {
        if (message.type.endsWith("/capability"))
          return {
            supported: true,
            pan: true,
            tilt: true,
            focus: false,
            zoom: false,
            presets,
          };
        calls.push(message);
      },
      resolveUrl: (path: string) => path,
      subscribeMessage: async () => {
        calls.push("motion");
        return () => calls.push("stop");
      },
    };
    root.append(style, ptz);
    document.body.replaceChildren(host);
    context.publish(
      {},
      {
        available: true,
        connection: "home_assistant",
        entityId: "camera.front",
        muted: true,
        overlayVisible: true,
        holdOverlay: () => {
          holds++;
          return () => holds--;
        },
        revealOverlay: () => undefined,
        setMuted: () => undefined,
        setTalkAudioActive: () => undefined,
      },
    );
  }, presets);
  await expect(page.locator(".ptz-control")).toBeVisible();
}

test("overlay scales above 768px while retaining its bottom and trailing anchor", async ({
  page,
}) => {
  await install(page, []);
  for (const width of [1100, 768, 769, 600]) {
    await page
      .locator("#fixture")
      .evaluate((el, width) => (el.style.width = `${width}px`), width);
    const host = (await page.locator("#fixture").boundingBox())!;
    const pad = page.locator(".ptz-control");
    await expect(pad).toHaveCSS("width", width > 768 ? "132px" : "88px");
    const box = (await pad.boundingBox())!;
    expect(host.x + host.width - box.x - box.width).toBeCloseTo(24, 1);
    expect(host.y + host.height - box.y - box.height).toBeCloseTo(10, 1);
  }
  await expect(page.locator(".preset-toggle")).toHaveCount(0);
});

for (const touch of [false, true]) {
  test(`overlay preset menu selects, dismisses and blocks video gestures, touch=${touch}`, async ({
    page,
  }) => {
    await install(page, [
      "Entrance",
      "Desk",
      "Hall",
      "Four",
      "Five",
      "Six",
      "Seven",
    ]);
    const trigger = page.getByRole("button", { name: "Camera presets" });
    const activate = async () => {
      if (touch) {
        const box = (await trigger.boundingBox())!;
        await page.touchscreen.tap(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
      } else await trigger.click();
    };
    await expect(trigger).toHaveCSS("background-color", "rgb(17, 17, 17)");
    await activate();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem")).toHaveCount(7);
    await expect(menu).toHaveJSProperty("popover", "manual");
    await expect
      .poll(() => menu.evaluate((el) => el.matches(":popover-open")))
      .toBe(true);
    if (touch) {
      const box = (await menu
        .getByRole("menuitem", { name: "Seven" })
        .boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    } else {
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
    }
    await expect(menu).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() =>
          (
            window as unknown as { ptzCalls: { preset: string }[] }
          ).ptzCalls.map((call) => call.preset),
        ),
      )
      .toEqual(["Seven"]);
    await activate();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await activate();
    await page.mouse.click(10, 10);
    await expect(menu).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { ptzBackgroundEvents: string[] })
              .ptzBackgroundEvents,
        ),
      )
      .toEqual([]);
  });
}

test("one preset recalls directly and retains a solid home button", async ({
  page,
}) => {
  await install(page, ["Entrance"]);
  const trigger = page.getByRole("button", { name: "Move camera to Entrance" });
  await expect(trigger.locator("ha-icon")).toHaveJSProperty("icon", "mdi:home");
  await trigger.click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as { ptzCalls: unknown[] }).ptzCalls.length,
      ),
    )
    .toBe(1);
});
