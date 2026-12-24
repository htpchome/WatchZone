import { expect, test, type Locator, type Page } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

test.use({ hasTouch: true });

async function installSwipeCard(
  page: Page,
  layout: Partial<Parameters<typeof installRecordings>[1]> & {
    companion?: "app" | "desktop";
    dashboardSwipe?: boolean;
    viewLayout?: "sidebar" | "panel";
    mouseSwipe?: boolean;
    previewOnEntry?: boolean;
  } = {},
) {
  const {
    companion,
    dashboardSwipe = true,
    viewLayout,
    mouseSwipe = false,
    previewOnEntry,
    ...options
  } = layout;
  await page.setViewportSize(
    companion === "desktop"
      ? { width: 1100, height: 850 }
      : { width: 390, height: 850 },
  );
  if (companion && companion !== "desktop") {
    await page.addInitScript((platform) => {
      Object.defineProperty(navigator, "userAgent", {
        value:
          platform === "iOS"
            ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Home Assistant/2026.9 Mobile/HomeAssistant, like Safari"
            : "Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 Mobile Home Assistant/2026.9",
      });
    }, options.phonePlatform);
  }
  await page.route(/\/$/u, (route) => {
    if (!route.request().isNavigationRequest()) return route.continue();
    return route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <home-assistant></home-assistant>
        <script type="module" src="/@vite/client"></script>
        <script type="module">
          history.replaceState(null, "", "/dashboard-swipe/0");
          const host = document.querySelector("home-assistant");
          host.hass = { callWS: async () => {
            document.body.dataset.swipeRoutes = "loaded";
            return {
              routes: ${JSON.stringify(dashboardSwipe ? ["/dashboard-swipe/previous", "/dashboard-swipe/0", "/dashboard-swipe/details"] : [])},
              mouse_swipe: ${mouseSwipe},
              preview_routes: ${JSON.stringify(previewOnEntry === undefined ? [] : ["/dashboard-swipe/0"])},
              excluded_preview_routes: ${JSON.stringify(previewOnEntry === false ? ["/dashboard-swipe/0"] : [])},
            };
          } };
          const shell = host.attachShadow({ mode: "open" });
          shell.innerHTML = "<hui-root></hui-root>";
          shell.querySelector("hui-root").attachShadow({ mode: "open" }).innerHTML =
            '<hui-view-container style="display:block"><hui-view style="display:block"><camera-optics-card></camera-optics-card></hui-view></hui-view-container>';
          if (${Boolean(viewLayout)}) {
            const view = shell.querySelector("hui-root").shadowRoot.querySelector("hui-view");
            const card = view.firstElementChild;
            const layout = document.createElement(${JSON.stringify(viewLayout ? `hui-${viewLayout}-view` : "")});
            layout.style.display = "block";
            view.append(layout);
            const root = layout.attachShadow({ mode: "open" });
            if (${viewLayout === "sidebar"}) {
              root.innerHTML = '<div style="display:grid;grid-template-columns:3fr 1fr"><slot></slot><aside id="off-card" style="min-height:100px">Another card</aside></div>';
            } else {
              root.innerHTML = '<slot></slot>';
              const gutter = document.createElement("div");
              gutter.id = "off-card";
              gutter.style.height = "120px";
              view.after(gutter);
            }
            layout.append(card);
          }
          await import("/src/main.ts");
        </script>`,
    });
  });
  await installRecordings(page, {
    dark: false,
    phone: companion !== "desktop",
    reviewCount: 12,
    ...options,
  });
  if (companion && companion !== "desktop")
    await expect(
      page.locator("camera-optics-card .companion-stage-dialog"),
    ).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute(
    "data-swipe-routes",
    "loaded",
  );
}

async function swipe(
  page: Page,
  browserName: string,
  surface: Locator,
  direction: "next" | "previous" | "vertical" = "next",
): Promise<void> {
  await surface.scrollIntoViewIfNeeded();
  const box = (await surface.boundingBox())!;
  const start = {
    x: Math.round(box.x + box.width * (direction === "next" ? 0.6 : 0.4)),
    y: Math.round(box.y + box.height * (direction === "vertical" ? 0.75 : 0.5)),
  };
  const end = {
    x:
      direction === "next"
        ? Math.max(45, start.x - 130)
        : direction === "previous"
          ? Math.min(page.viewportSize()!.width - 45, start.x + 130)
          : start.x,
    y: direction === "vertical" ? Math.max(15, start.y - 90) : start.y,
  };
  if (browserName !== "chromium") {
    await surface.evaluate(
      (element, { start, end }) => {
        const point = ({ x, y }: typeof start) => ({
          identifier: 1,
          clientX: x,
          clientY: y,
          pageX: x + window.scrollX,
          pageY: y + window.scrollY,
          target: element,
        });
        for (const [type, coordinates] of [
          ["touchstart", start],
          ["touchmove", end],
          ["touchend", end],
        ] as const) {
          const event = new Event(type, {
            bubbles: true,
            composed: true,
            cancelable: true,
          });
          const changedTouches = [point(coordinates)];
          const touches = type === "touchend" ? [] : changedTouches;
          Object.assign(event, {
            touches,
            targetTouches: touches,
            changedTouches,
          });
          element.dispatchEvent(event);
        }
        return new Promise(requestAnimationFrame);
      },
      { start, end },
    );
    return;
  }

  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  try {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start],
    });
    for (let step = 1; step <= 6; step++) {
      const x = start.x + ((end.x - start.x) * step) / 6;
      const y = start.y + ((end.y - start.y) * step) / 6;
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y }],
      });
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  } finally {
    await client.detach();
  }
  await page.evaluate(() => new Promise(requestAnimationFrame));
}

async function mouseSwipeOn(
  page: Page,
  surface: Locator,
  direction: -1 | 1,
): Promise<void> {
  await surface.scrollIntoViewIfNeeded();
  const box = (await surface.boundingBox())!;
  const x = box.x + box.width * (direction > 0 ? 0.25 : 0.75);
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + direction * 100, y, { steps: 6 });
  await page.mouse.up();
}

test("a mouse swipe on a Review opens All without playing the review", async ({
  page,
}) => {
  await installSwipeCard(page, { companion: "desktop", mouseSwipe: true });
  const card = page.locator("camera-optics-card");
  await card.evaluate((element) => {
    (element as HTMLElement).style.cursor = "grabbing";
  });
  await expect(card.locator("ha-card")).toHaveCSS("cursor", "auto");
  await page
    .getByRole("navigation", { name: "Activity modules" })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();
  const tile = page.locator("wzc-reviews button.tile-player").first();
  await expect(tile).toBeVisible();
  await expect(tile).toHaveCSS("cursor", "pointer");
  await mouseSwipeOn(page, tile, 1);
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
  await expect(page.locator("wzc-recorded-video-viewer")).toHaveCount(0);
  await expect(page).toHaveURL(/\/0$/u);
});

test("a mouse swipe on a Preview tile returns to the last camera while a click opens the tile", async ({
  page,
}) => {
  await installSwipeCard(page, { companion: "desktop", mouseSwipe: true });
  const navigation = page.locator("wzc-camera-navigation");
  const all = navigation.getByRole("tab", { name: "All", exact: true });
  const back = navigation.getByRole("tab", { name: /Back porch/ });
  const front = navigation.getByRole("tab", { name: /Front porch/ });
  await back.click();
  await all.click();
  const preview = page.locator("wzc-camera-preview");
  const frontTile = preview.getByRole("button", {
    name: "Front porch",
    exact: true,
  });
  await expect(frontTile).toBeVisible();
  await mouseSwipeOn(page, frontTile, -1);
  await expect(preview).toHaveCount(0);
  await expect(back).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/0$/u);

  await all.click();
  await frontTile.click();
  await expect(front).toHaveAttribute("aria-selected", "true");
});

test("a mouse swipe next to the Sidebar card uses All and returns to the same camera", async ({
  page,
}) => {
  await installSwipeCard(page, {
    viewLayout: "sidebar",
    companion: "desktop",
    mouseSwipe: true,
  });
  const navigation = page.locator("wzc-camera-navigation");
  const camera = navigation.getByRole("tab", { name: /Back porch/ });
  await camera.click();
  await expect(camera).toHaveAttribute("aria-selected", "true");

  const gutter = page.locator("#off-card");
  const { x, y } = (await gutter.boundingBox())!;
  const drag = async (distance: number) => {
    await page.mouse.move(x + 125, y + 90);
    await page.mouse.down();
    await page.mouse.move(x + 125 + distance, y + 90, { steps: 6 });
    await page.mouse.up();
  };

  await drag(110);
  const preview = page.locator("wzc-camera-preview");
  await expect(preview).toBeVisible();
  await expect(page).toHaveURL(/\/0$/u);
  await drag(-110);
  await expect(preview).toHaveCount(0);
  await expect(camera).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/0$/u);

  await drag(110);
  await expect(preview).toBeVisible();
  await drag(110);
  await expect(page).toHaveURL(/\/previous$/u);
});

test("a touch swipe in the Panel view gutter uses All before the previous dashboard view", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page, { viewLayout: "panel" });
  const gutter = page.locator("#off-card");
  await swipe(page, browserName, gutter, "previous");
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
  await expect(page).toHaveURL(/\/0$/u);
  await swipe(page, browserName, gutter, "previous");
  await expect(page).toHaveURL(/\/previous$/u);
});

for (const includePreview of [true, false]) {
  test(`the first off-card swipe into a view ${includePreview ? "opens" : "skips"} All`, async ({
    page,
  }) => {
    await installSwipeCard(page, {
      companion: "desktop",
      mouseSwipe: true,
      previewOnEntry: includePreview,
    });
    await page.locator("camera-optics-card").evaluate((card) => {
      type TestCard = HTMLElement & {
        hass: unknown;
        setConfig(config: unknown): void;
      };
      const view = card.parentElement!;
      const adjacent = document.createElement("div");
      adjacent.id = "adjacent-surface";
      adjacent.style.height = "140px";
      const hass = (card as TestCard).hass;
      card.replaceWith(adjacent);
      history.replaceState(null, "", "/dashboard-swipe/previous");
      window.dispatchEvent(new Event("location-changed"));
      window.addEventListener("location-changed", () => {
        if (location.pathname !== "/dashboard-swipe/0") return;
        requestAnimationFrame(() => {
          const freshCard = document.createElement(
            "camera-optics-card",
          ) as TestCard;
          freshCard.setConfig({
            type: "custom:camera-optics-card",
            card_height_mode: "auto",
            cameras: [{ entity_id: "camera.front", title: "Front porch" }],
          });
          freshCard.hass = hass;
          view.prepend(freshCard);
        });
      });
    });

    const outside = page.locator("#adjacent-surface");
    const all = page.locator("wzc-camera-preview");
    const navigation = page.locator("wzc-camera-navigation");
    await mouseSwipeOn(page, outside, -1);
    await expect(page).toHaveURL(/\/0$/u);
    if (includePreview) {
      await expect(all).toBeVisible();
      await mouseSwipeOn(page, outside, -1);
      await expect(all).toHaveCount(0);
      await expect(navigation).toBeVisible();
      await expect(page).toHaveURL(/\/0$/u);
      await mouseSwipeOn(page, outside, 1);
      await expect(all).toBeVisible();
    } else {
      await expect(navigation).toBeVisible();
      await expect(all).toHaveCount(0);
      await navigation.getByRole("tab", { name: "All", exact: true }).click();
      await expect(all).toBeVisible();
    }
    await mouseSwipeOn(page, outside, 1);
    await expect(page).toHaveURL(/\/previous$/u);
  });
}

test("an outside swipe uses dashboard navigation when two cards could open All", async ({
  page,
}) => {
  await installSwipeCard(page, {
    viewLayout: "panel",
    companion: "desktop",
    mouseSwipe: true,
  });
  const card = page.locator("camera-optics-card");
  await expect(card.locator("wzc-camera-navigation")).toBeVisible();
  await card.evaluate((element) => {
    const anotherCard = document.createElement("camera-optics-card");
    Object.defineProperty(anotherCard, "stageNavigation", {
      value: {
        previewAvailable: true,
        previewActive: false,
        openPreview: () => true,
      },
    });
    anotherCard.style.cssText = "display:block;height:40px";
    element.after(anotherCard);
  });
  const gutter = page.locator("#off-card");
  await gutter.evaluate((element) => element.parentElement?.prepend(element));
  await mouseSwipeOn(page, gutter, 1);
  await expect(page).toHaveURL(/\/previous$/u);
  await expect(page.locator("wzc-camera-preview")).toHaveCount(0);
});

test("touch can navigate from a Review tile without opening playback", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page);
  await page
    .getByRole("navigation", { name: "Activity modules" })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();

  const tile = page.locator("wzc-reviews button.tile-player").first();
  await page.evaluate(() => {
    window.addEventListener(
      "click",
      (event) => {
        if (
          event
            .composedPath()
            .some(
              (target) =>
                target instanceof HTMLButtonElement &&
                target.matches(".tile-player"),
            )
        ) {
          document.body.dataset.tileActivated = "true";
        }
      },
      true,
    );
  });
  await swipe(page, browserName, tile, "previous");
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-tile-activated");
  await expect(page.locator("wzc-camera-navigation")).toHaveCount(0);
  await page
    .locator("wzc-camera-preview")
    .getByRole("button", { name: "Front porch", exact: true })
    .tap();
  await tile.tap();
  await expect(page.locator("body")).toHaveAttribute(
    "data-tile-activated",
    "true",
  );
});

for (const phonePlatform of ["Android", "iOS"] as const) {
  test(`${phonePlatform} Companion routes touch from card controls and preserves camera gestures`, async ({
    page,
    browserName,
  }) => {
    await installSwipeCard(page, { companion: "app", phonePlatform });
    const stage = page.locator(".companion-stage-dialog");
    const camera = stage.getByRole("group", { name: "Camera 1 of 2" });
    await swipe(page, browserName, camera);
    await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

    await swipe(
      page,
      browserName,
      stage.locator("wzc-camera-navigation .viewport"),
    );
    await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);

    const activity = stage.getByRole("navigation", {
      name: "Activity modules",
    });
    const exports = activity.getByRole("button", {
      name: "Exports",
      exact: true,
    });
    await swipe(page, browserName, exports, "previous");
    await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
    const preview = stage.locator("wzc-camera-preview");
    await expect(preview).toBeVisible();
    await expect(stage.locator("wzc-camera-navigation")).toHaveCount(0);
    await swipe(page, browserName, preview.locator(".toolbar"), "previous");
    await expect(page).toHaveURL(/\/dashboard-swipe\/previous$/u);
  });
}

test("the full landscape Companion card routes a swipe through its top-layer wrapper", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page, { companion: "app" });
  await page.setViewportSize({ width: 850, height: 390 });
  const stage = page.locator(".companion-stage-dialog");
  await expect(stage).toHaveAttribute("role", "dialog");
  const activity = stage.getByRole("navigation", { name: "Activity modules" });
  const exports = activity.getByRole("button", {
    name: "Exports",
    exact: true,
  });
  await swipe(page, browserName, exports, "previous");
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
  await expect(stage.locator("wzc-camera-preview")).toBeVisible();
});

test("Full Stage can swipe to All when dashboard swipes are disabled", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page, { dashboardSwipe: false });
  const activity = page.getByRole("navigation", { name: "Activity modules" });
  await swipe(
    page,
    browserName,
    activity.getByRole("button", { name: "Exports", exact: true }),
    "previous",
  );
  const preview = page.locator("wzc-camera-preview");
  await expect(preview).toBeVisible();
  await swipe(page, browserName, preview.locator(".toolbar"), "previous");
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
});

test("the vertical recording timeline yields horizontal swipes without seeking", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page, { companion: "app" });
  await page.getByRole("tab", { name: "Timeline", exact: true }).tap();
  const timeline = page.locator(
    "wzc-recording-timeline wzc-timeline [role=slider]",
  );
  await expect(timeline).toBeVisible();
  await timeline.evaluate(() => {
    window.addEventListener("wzc-timeline-change", (event) => {
      if ((event as CustomEvent).detail.phase === "commit")
        document.body.dataset.timelineCommitted = "true";
    });
  });
  await swipe(page, browserName, timeline, "previous");
  await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute(
    "data-timeline-committed",
  );
});

test("swiping toward the next dashboard view skips All", async ({
  page,
  browserName,
}) => {
  await installSwipeCard(page);
  const exports = page
    .getByRole("navigation", { name: "Activity modules" })
    .getByRole("button", { name: "Exports", exact: true });
  await swipe(page, browserName, exports, "next");
  await expect(page).toHaveURL(/\/dashboard-swipe\/details$/u);
  await expect(page.locator("wzc-camera-preview")).toHaveCount(0);
});

for (const dashboardSwipe of [true, false]) {
  test(`reversing the All swipe returns to the same camera with dashboard swipes ${dashboardSwipe ? "on" : "off"}`, async ({
    page,
    browserName,
  }) => {
    await installSwipeCard(page, { dashboardSwipe });
    const navigation = page.locator("wzc-camera-navigation");
    const backPorch = navigation.getByRole("tab", { name: /Back porch/ });
    const nextCameras = navigation.locator(".next .overflow-control");
    await expect(backPorch.or(nextCameras).first()).toBeVisible();
    if (!(await backPorch.isVisible())) await nextCameras.tap();
    await backPorch.tap();
    await expect(
      navigation.getByRole("tab", { name: /Back porch/ }),
    ).toHaveAttribute("aria-selected", "true");
    const activity = page.getByRole("navigation", { name: "Activity modules" });
    await swipe(
      page,
      browserName,
      activity.getByRole("button", { name: "Exports", exact: true }),
      "previous",
    );
    const preview = page.locator("wzc-camera-preview");
    await expect(preview).toBeVisible();
    await swipe(page, browserName, preview.locator(".toolbar"), "next");
    await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
    await expect(preview).toHaveCount(0);
    await expect(
      navigation.getByRole("tab", { name: /Back porch/ }),
    ).toHaveAttribute("aria-selected", "true");
  });
}

for (const [placement, orientation] of [
  ["side_drawer", "vertical"],
  ["bottom_drawer", "horizontal"],
] as const) {
  test(`activity ${placement} reserves only its paging axis`, async ({
    page,
    browserName,
  }) => {
    await installSwipeCard(page, {
      companion: "desktop",
      cameraOnly: true,
      cameraOnlyCarousel: placement,
      reviewCount: 32,
    });
    await page.locator("camera-optics-card").evaluate((card) => {
      Object.assign(card.style, { width: "650px", marginLeft: "380px" });
    });
    const camera = page.locator("wzc-camera .viewport").first();
    await camera.hover({ force: true });
    const frame = page.locator("wzc-carousel-frame");
    await frame.getByRole("button", { name: "Open camera activity" }).click();
    await expect(frame).toHaveAttribute("effective-placement", placement);
    await expect(frame.locator(".frame")).not.toHaveAttribute(
      "data-moving",
      "true",
    );
    const viewport = frame.locator(
      `wzc-reviews [data-carousel-orientation=${orientation}]`,
    );
    await expect(viewport).toBeVisible();
    if (orientation === "vertical") {
      await swipe(page, browserName, viewport, "vertical");
      await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
      if (browserName === "chromium")
        await expect
          .poll(() => viewport.evaluate((el) => el.scrollTop))
          .toBeGreaterThan(0);
    }
    await swipe(page, browserName, viewport);
    if (orientation === "vertical") {
      await expect(page).toHaveURL(/\/dashboard-swipe\/details$/u);
    } else {
      await expect(page).toHaveURL(/\/dashboard-swipe\/0$/u);
      if (browserName === "chromium")
        await expect
          .poll(() => viewport.evaluate((el) => el.scrollLeft))
          .toBeGreaterThan(0);
    }
  });
}
