import { expect, test, type Locator } from "@playwright/test";
import { installRecordings } from "./recording-history-fixture";

test.use({ hasTouch: true });

test("touch can navigate from a Review tile without opening playback", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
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
              routes: ["/dashboard-swipe/0", "/dashboard-swipe/details"],
              mouse_swipe: false,
            };
          } };
          const shell = host.attachShadow({ mode: "open" });
          shell.innerHTML = "<hui-root></hui-root>";
          shell.querySelector("hui-root").attachShadow({ mode: "open" }).innerHTML =
            '<hui-view-container style="display:block"><hui-view style="display:block"><camera-optics-card></camera-optics-card></hui-view></hui-view-container>';
          await import("/src/main.ts");
        </script>`,
    });
  });
  await installRecordings(page, { dark: false, phone: true, reviewCount: 4 });
  await expect(page.locator("body")).toHaveAttribute(
    "data-swipe-routes",
    "loaded",
  );
  await page
    .getByRole("navigation", { name: "Activity modules" })
    .getByRole("button", { name: "Reviews", exact: true })
    .click();

  async function swipe(surface: Locator): Promise<void> {
    await surface.scrollIntoViewIfNeeded();
    const box = (await surface.boundingBox())!;
    const y = Math.round(box.y + box.height / 2);
    const startX = Math.round(box.x + box.width * 0.75);
    const endX = Math.round(box.x + box.width * 0.25);
    if (browserName !== "chromium") {
      await surface.evaluate(
        (element, { startX, endX, y }) => {
          const point = (clientX: number) => ({
            identifier: 1,
            clientX,
            clientY: y,
          });
          for (const [type, x] of [
            ["touchstart", startX],
            ["touchmove", endX],
            ["touchend", endX],
          ] as const) {
            const event = new Event(type, {
              bubbles: true,
              composed: true,
              cancelable: true,
            });
            Object.assign(event, {
              touches: type === "touchend" ? [] : [point(x)],
              changedTouches: [point(x)],
            });
            element.dispatchEvent(event);
          }
        },
        { startX, endX, y },
      );
      return;
    }

    const client = await page.context().newCDPSession(page);
    await client.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    try {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: startX, y }],
      });
      for (let step = 1; step <= 6; step++) {
        const x = startX + ((endX - startX) * step) / 6;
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
  }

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
  await swipe(tile);
  await expect(page).toHaveURL(/\/dashboard-swipe\/details$/u);
  await expect(page.locator("body")).not.toHaveAttribute("data-tile-activated");
  await tile.tap();
  await expect(page.locator("body")).toHaveAttribute(
    "data-tile-activated",
    "true",
  );
});
