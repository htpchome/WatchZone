import { expect, test, type Page } from "@playwright/test";

async function openDashboard(page: Page, mouseSwipe = false): Promise<void> {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.route("**/dashboard-swipe/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <home-assistant></home-assistant>
        <script type="module" src="/@vite/client"></script>
        <script type="module">
          const app = document.querySelector("home-assistant");
          app.hass = {
            callWS: async ({type, dashboard_path}) => {
              document.body.dataset.dashboard = dashboard_path;
              if (type !== "camera_optics/swipe_navigation/routes") throw new Error(type);
              return {
                routes: dashboard_path === "dashboard-swipe" ? [
                  "/dashboard-swipe/0", "/dashboard-swipe/detail", "/dashboard-swipe/last"
                ] : [],
                mouse_swipe: ${mouseSwipe},
              };
            },
          };
          const shell = app.attachShadow({mode:"open"});
          const main = document.createElement("home-assistant-main");
          shell.append(main);
          const content = main.attachShadow({mode:"open"});
          content.innerHTML = "<ha-drawer><hui-root></hui-root></ha-drawer>";
          const root = content.querySelector("hui-root").attachShadow({mode:"open"});
          root.innerHTML = \`
            <div main-title style="height: 50px">Dashboard title</div>
            <hui-view-container style="display:block;padding-inline:16px">
              <hui-view style="display:block">
                <wzc-carousel-frame style="display:block">
                  <div id="content" style="height:280px;touch-action:pan-y"></div>
                  <div id="drawer-handle" style="height:24px;touch-action:none"></div>
                </wzc-carousel-frame>
                <input id="slider" type="range" />
                <wzc-camera style="display:block"><div id="camera" class="swiper camera-carousel camera-carousel-interactive" style="height:220px"></div></wzc-camera>
              </hui-view>
            </hui-view-container>\`;
          await import("/src/main.ts");
        </script>`,
    }),
  );
  await page.goto("/dashboard-swipe/0");
  await expect(page.locator("body")).toHaveAttribute(
    "data-dashboard",
    "dashboard-swipe",
  );
}

async function touchSwipe(
  page: Page,
  startX: number,
  endX: number,
  options: {
    readonly target?: string;
    readonly deltaY?: number;
    readonly opensMenu?: boolean;
    readonly canceled?: boolean;
    readonly browserHistoryChanged?: boolean;
  } = {},
): Promise<void> {
  await page.evaluate(
    async ({
      startX,
      endX,
      target,
      deltaY,
      opensMenu,
      canceled,
      browserHistoryChanged,
    }) => {
      const main = document
        .querySelector("home-assistant")!
        .shadowRoot!.querySelector("home-assistant-main")!;
      let source = main.shadowRoot!.querySelector("hui-root")!;
      for (const selector of target.split(" >>> ")) {
        source = source.shadowRoot!.querySelector(selector)!;
      }
      const start = { identifier: 1, clientX: startX, clientY: 120 };
      const end = { identifier: 1, clientX: endX, clientY: 120 + deltaY };
      for (const [type, touches, changedTouches] of [
        ["touchstart", [start], [start]],
        ["touchmove", [end], [end]],
        ["touchend", [], [end]],
      ] as const) {
        if (type === "touchend" && canceled)
          source.dispatchEvent(
            new Event("touchcancel", { bubbles: true, composed: true }),
          );
        const event = new Event(type, {
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        Object.assign(event, { touches, changedTouches });
        source.dispatchEvent(event);
        if (event.defaultPrevented)
          throw new Error("Touch defaults were prevented");
      }
      if (opensMenu) {
        main.dispatchEvent(
          new CustomEvent("hass-toggle-menu", {
            bubbles: true,
            composed: true,
            detail: { open: true },
          }),
        );
      }
      if (browserHistoryChanged)
        window.dispatchEvent(new PopStateEvent("popstate"));
      await new Promise(requestAnimationFrame);
    },
    {
      startX,
      endX,
      target: options.target ?? "#content",
      deltaY: options.deltaY ?? 0,
      opensMenu: options.opensMenu ?? false,
      canceled: options.canceled ?? false,
      browserHistoryChanged: options.browserHistoryChanged ?? false,
    },
  );
}

test("touch swipes follow selected views and yield to native edges and controls", async ({
  page,
}) => {
  await openDashboard(page);
  await touchSwipe(page, 367, 105);
  await touchSwipe(page, 38, 110);
  await touchSwipe(page, 285, 110, { opensMenu: true });
  await touchSwipe(page, 285, 110, { canceled: true });
  await touchSwipe(page, 285, 110, { browserHistoryChanged: true });
  await touchSwipe(page, 285, 110, { deltaY: 210 });
  await touchSwipe(page, 285, 110, { target: "#slider" });
  await touchSwipe(page, 285, 110, { target: "#drawer-handle" });
  await touchSwipe(page, 285, 110, { target: "#camera" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

  await touchSwipe(page, 280, 114);
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  await touchSwipe(page, 20, 240);
  await touchSwipe(page, 368, 115);
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  await touchSwipe(page, 280, 114, { target: "[main-title]" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/last$/u);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  await touchSwipe(page, 115, 280);
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

  await page.evaluate(() => {
    history.pushState(null, "", "/dashboard-swipe/unselected");
    window.dispatchEvent(new Event("location-changed"));
  });
  await touchSwipe(page, 280, 114);
  await expect(page).toHaveURL(/\/dashboard-swipe\/unselected$/u);
});

async function addLivePresentation(page: Page) {
  const camera = page.locator("#camera");
  await camera.evaluate(async (element, path) => {
    await import(path);
    element.append(document.createElement("wzc-camera-live"));
  }, "/src/stage/camera-presentation/live/presentation.ts");
  const surface = camera.locator(".media-surface");
  await expect(surface).toHaveCSS("touch-action", "pan-y");
  return { camera, surface };
}

test("the Camera module keeps its gestures with or without an active carousel", async ({
  page,
}) => {
  await openDashboard(page);
  const { camera } = await addLivePresentation(page);
  const target = "#live >>> .media-surface";
  await camera.locator("wzc-camera-live").evaluate((element) => {
    element.id = "live";
  });

  await touchSwipe(page, 280, 114, { target });
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

  await camera.evaluate((element) =>
    element.classList.remove("swiper", "camera-carousel-interactive"),
  );
  await touchSwipe(page, 280, 114, { target });
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

  await touchSwipe(page, 280, 114, { target: "#content" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
});

for (const mouseSwipe of [false, true]) {
  test(`mouse drags ${mouseSwipe ? "work when enabled" : "leave the view alone by default"}`, async ({
    page,
  }) => {
    await openDashboard(page, mouseSwipe);
    if (mouseSwipe) {
      await page.mouse.move(280, 120);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(114, 120);
      await page.mouse.up({ button: "right" });
      await page.mouse.move(280, 120);
      await page.mouse.down();
      await page.mouse.move(114, 120);
      await page.mouse.down({ button: "right" });
      await page.mouse.up({ button: "right" });
      await page.mouse.up();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
    }
    await page.mouse.move(280, 120);
    await page.mouse.down();
    await page.mouse.move(114, 120, { steps: 6 });
    await page.mouse.up();
    if (!mouseSwipe) {
      await page.evaluate(() => new Promise(requestAnimationFrame));
      await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
    } else {
      await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
    }
  });
}

test("Chromium touch input swipes over the passive activity frame", async ({
  browserName,
  page,
}) => {
  test.skip(browserName !== "chromium", "CDP touch input is Chromium-specific");
  await openDashboard(page);
  const bounds = (await page.locator("#content").boundingBox())!;
  const y = Math.floor(bounds.y + bounds.height / 2);
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  try {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 280, y }],
    });
    for (const x of [250, 220, 190, 160, 130]) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y }],
      });
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  } finally {
    await client.detach();
  }
});
