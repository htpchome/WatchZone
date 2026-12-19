import { expect, test, type Page } from "@playwright/test";

async function openDashboard(
  page: Page,
  mouseSwipe = false,
  transition?: "fade" | "slide",
  initialView = "0",
  autoMount = false,
): Promise<void> {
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
                transition: ${JSON.stringify(transition)},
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
            <hui-view-container style="display:flex;padding-inline:16px">
              <hui-view id="outgoing" style="flex:1">
                <wzc-carousel-frame style="display:block">
                  <div id="content" style="height:280px;touch-action:pan-y"></div>
                  <div id="drawer-handle" style="height:24px;touch-action:none"></div>
                </wzc-carousel-frame>
                <input id="slider" type="range" />
                <wzc-camera style="display:block"><div id="camera" class="swiper camera-carousel camera-carousel-interactive" style="height:220px"></div></wzc-camera>
              </hui-view>
            </hui-view-container>\`;
          window.addEventListener("fixture-mount-view", () => {
            const view = document.createElement("hui-view");
            view.id = "incoming";
            view.style.flex = "1";
            root.querySelector("hui-view").replaceWith(view);
          });
          window.addEventListener("fixture-render-view", () => {
            const view = root.querySelector("#incoming");
            view.innerHTML = '<div style="height: 200px">Destination view</div><div id="fixed-view-control" style="position:fixed;left:4px;top:4px">Fixed control</div>';
          });
          const startViewTransition = document.startViewTransition.bind(document);
          document.startViewTransition = (...args) => {
            document.body.dataset.snapshot = "started";
            const transition = startViewTransition(...args);
            void transition.ready.then(() => {
              document.body.dataset.nativeSnapshots = document.getAnimations()
                .map((animation) => animation.effect?.pseudoElement)
                .filter(Boolean).join(" ");
            }, () => undefined);
            void transition.finished.then(() => {
              document.body.dataset.snapshot = "finished";
            }, () => undefined);
            return transition;
          };
          if (${autoMount}) {
            window.addEventListener("location-changed", () => {
              window.dispatchEvent(new Event("fixture-mount-view"));
              window.dispatchEvent(new Event("fixture-render-view"));
            });
          }
          const animate = Element.prototype.animate;
          Element.prototype.animate = function(...args) {
            const animation = animate.apply(this, args);
            if (args[1]?.pseudoElement?.startsWith("::view-transition-")) {
              const layers = JSON.parse(document.body.dataset.snapshotLayers ?? "[]");
              layers.push({ layer: args[1].pseudoElement, frames: animation.effect.getKeyframes() });
              document.body.dataset.snapshotLayers = JSON.stringify(layers);
              document.body.dataset.viewportClip =
                document.documentElement.style.getPropertyValue("--wzc-dashboard-transition-clip");
            }
            return animation;
          };
          await import("/src/main.ts");
        </script>`,
    }),
  );
  await page.goto(`/dashboard-swipe/${initialView}`);
  await expect(page.locator("body")).toHaveAttribute(
    "data-dashboard",
    "dashboard-swipe",
  );
  if (transition) {
    await page.evaluate(async (path) => {
      await import(path);
    }, "/src/features/swipe-navigation/view-transition.ts");
  }
}

for (const effect of ["fade", "slide left", "slide right"] as const) {
  test(`dashboard ${effect} animates both snapshots inside the existing viewport`, async ({
    page,
    browserName,
  }) => {
    const slide = effect !== "fade";
    const right = effect === "slide right";
    const direction = right ? -1 : 1;
    await openDashboard(page, false, slide ? "slide" : "fade", "detail", true);
    const toolbar = page.locator("[main-title]");
    const headerBefore = await toolbar.boundingBox();
    await touchSwipe(page, right ? 100 : 300, right ? 300 : 100);
    await expect(page).toHaveURL(right ? /\/0$/ : /\/last$/);
    await expect(page.locator("#outgoing")).toHaveCount(0);
    await expect(page.getByText("Destination view")).toBeAttached();
    const body = page.locator("body");
    await expect(body).toHaveAttribute(
      "data-native-snapshots",
      /view-transition-old.*view-transition-new|view-transition-new.*view-transition-old/,
    );
    await expect(body).toHaveAttribute(
      "data-snapshot-layers",
      /view-transition-old.*view-transition-new|view-transition-new.*view-transition-old/,
    );
    const shot = await body.evaluate((element) => ({
      layers: JSON.parse(element.dataset.snapshotLayers ?? "[]") as {
        layer: string;
        frames: ComputedKeyframe[];
      }[],
      viewportClip: element.dataset.viewportClip ?? "",
    }));
    const first = shot.layers.find(({ layer }) =>
      layer.startsWith("::view-transition-old"),
    );
    const second = shot.layers.find(({ layer }) =>
      layer.startsWith("::view-transition-new"),
    );
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    if (slide && browserName === "firefox") {
      expect(first!.frames.map((frame) => Number(frame.opacity))).toEqual([
        1, 1,
      ]);
      expect(second!.frames.map((frame) => frame.clipPath)).toEqual(
        right
          ? ["inset(58px 382px 0px 8px)", "inset(58px 8px 0px)"]
          : ["inset(58px 8px 0px 382px)", "inset(58px 8px 0px)"],
      );
    } else if (slide) {
      expect(first!.frames.map((frame) => frame.transform)).toEqual([
        "translateX(0%)",
        `translateX(${-direction * 100}%)`,
      ]);
      expect(second!.frames.map((frame) => frame.transform)).toEqual([
        `translateX(${direction * 100}%)`,
        "translateX(0%)",
      ]);
    } else {
      expect(first!.frames.map((frame) => Number(frame.opacity))).toEqual([
        1, 0,
      ]);
      expect(second!.frames.map((frame) => Number(frame.opacity))).toEqual([
        0, 1,
      ]);
    }
    if (browserName !== "firefox")
      expect(shot.viewportClip).toContain(
        `inset(${headerBefore!.y + headerBefore!.height}px`,
      );
    expect(await toolbar.boundingBox()).toEqual(headerBefore);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue(
            "--wzc-dashboard-transition-clip",
          ),
        ),
      )
      .toBe("");
  });
}

test("a slow destination can paint after the snapshot deadline", async ({
  page,
}) => {
  await openDashboard(page, false, "fade");
  await touchSwipe(page, 300, 130);
  await expect(page).toHaveURL(/\/detail$/);
  await expect(page.locator("body")).toHaveAttribute(
    "data-snapshot",
    "finished",
  );
  await page.evaluate(() => {
    window.dispatchEvent(new Event("fixture-mount-view"));
    window.dispatchEvent(new Event("fixture-render-view"));
  });
  await expect(page.getByText("Destination view")).toBeVisible();
});

for (const scenario of [
  "instant",
  "reduced motion",
  "slide with reduced motion",
  "browser navigation",
] as const) {
  test(`dashboard animation is skipped for ${scenario}`, async ({ page }) => {
    if (scenario.includes("reduced motion"))
      await page.emulateMedia({ reducedMotion: "reduce" });
    await openDashboard(
      page,
      false,
      scenario === "instant"
        ? undefined
        : scenario === "slide with reduced motion"
          ? "slide"
          : "fade",
    );
    await touchSwipe(page, 300, 130);
    await expect(page).toHaveURL(/\/detail$/);
    if (scenario === "browser navigation") {
      await page.goBack();
      await expect(page).toHaveURL(/\/0$/);
    }
    await page.evaluate(() => {
      window.dispatchEvent(new Event("fixture-mount-view"));
      window.dispatchEvent(new Event("fixture-render-view"));
    });
    await expect(page.getByText("Destination view")).toBeVisible();
    if (scenario !== "browser navigation")
      await expect(page.locator("body")).not.toHaveAttribute("data-snapshot");
  });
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
    readonly preventsDefault?: boolean;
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
      preventsDefault,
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
        if (event.defaultPrevented !== (type === "touchend" && preventsDefault))
          throw new Error(`Unexpected default prevention on ${type}`);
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
      preventsDefault: options.preventsDefault ?? false,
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

test("tap controls in Entities rows still tap and allow a horizontal swipe", async ({
  page,
}) => {
  await openDashboard(page);
  await page.locator("hui-view").evaluate((view) => {
    const row = document.createElement("hui-generic-entity-row");
    const slot = document.createElement("slot");
    slot.addEventListener("touchend", (event) => event.stopPropagation());
    row.attachShadow({ mode: "open" }).append(slot);
    row.innerHTML = '<button id="row-control">Toggle light</button>';
    row.addEventListener("click", () => {
      row.dataset.clicks = String(Number(row.dataset.clicks ?? 0) + 1);
    });
    view.append(row);
  });
  const row = page.locator("hui-generic-entity-row");
  const control = row.getByRole("button", { name: "Toggle light" });
  await control.click();
  await expect(row).toHaveAttribute("data-clicks", "1");
  await touchSwipe(page, 280, 114, {
    target: "#row-control",
    preventsDefault: true,
  });
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  await expect(row).toHaveAttribute("data-clicks", "1");
});

test("dashboard exceptions protect the matching control and preserve nearby swipe targets", async ({
  page,
}) => {
  await openDashboard(page);
  await page.locator("hui-view").evaluate((view) => {
    const add = (id: string, tag: string, html: string): void => {
      const card = document.createElement(tag);
      card.id = id;
      card.attachShadow({ mode: "open" }).innerHTML = html;
      view.append(card);
    };
    const scrollStrip = (className: string) =>
      `<div class="${className}" style="width:100px;overflow:hidden">
        <div style="width:200px;height:10px"></div>
      </div>`;
    add("header", "hui-view-header", scrollStrip("badges scroll"));
    add("heading", "hui-heading-card", scrollStrip("badges"));
    add("weather", "hui-weather-forecast-card", scrollStrip("forecast"));
    add(
      "camera-carousel",
      "advanced-camera-card-carousel",
      scrollStrip("embla__container"),
    );
    add("floor", "floor3d-card", "<canvas></canvas><p>Floor title</p>");
    add("unrelated", "other-card", "<canvas></canvas>");
    view.insertAdjacentHTML(
      "beforeend",
      `<div id="plotly"><svg><g class="rangeslider-container"></g></svg></div>
       <remote-touchpad id="remote"><span id="touchpad"></span></remote-touchpad>
       <remote-dialog id="remote-keyboard"></remote-dialog>`,
    );
  });

  for (const target of [
    "#header >>> .badges",
    "#heading >>> .badges",
    "#weather >>> .forecast",
    "#camera-carousel >>> .embla__container",
    "#floor >>> canvas",
    "#plotly .rangeslider-container",
    "#touchpad",
    "#remote-keyboard",
  ]) {
    await touchSwipe(page, 280, 114, { target });
    await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
  }
  await touchSwipe(page, 280, 114, { target: "#floor >>> p" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
  await touchSwipe(page, 114, 280, { target: "#unrelated >>> canvas" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

  await page.locator("#header .badges").evaluate((row) => {
    const badge = row.firstElementChild as HTMLElement;
    badge.style.width = "80px";
    badge.style.height = "50px";
    (row as HTMLElement).style.height = "15px";
  });
  await touchSwipe(page, 280, 114, { target: "#header >>> .badges" });
  await expect(page).toHaveURL(/\/dashboard-swipe\/detail$/u);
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
