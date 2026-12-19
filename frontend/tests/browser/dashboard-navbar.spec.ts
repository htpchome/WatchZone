import { expect, test, type Page } from "@playwright/test";

import { openAdministration } from "./administration-fixture";

async function openDashboard(page: Page, mobile: boolean): Promise<void> {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.route("**/navbar-fixture/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html>
      <home-assistant></home-assistant>
      <script type="module" src="/@vite/client"></script>
      <script type="module">
        if (${mobile}) Object.defineProperty(navigator, "userAgent", {
          value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari",
        });
        const host = document.querySelector("home-assistant");
        host.hass = {
          connection: {},
          callWS: async (message) => {
            if (message.type !== "camera_optics/dashboard_navbar/resolve") return { routes: [] };
            document.body.dataset.device = message.device;
            return message.view === "0" ? {
              position: "bottom", appearance: "stacked", automatic: true,
              catalog_available: true,
              automatic_links: [{ title: "Front", path: "/navbar-fixture/0", icon: "mdi:camera", show_title: false }],
              custom_links: [{ title: "Garage", path: "/navbar-fixture/garage", icon: "mdi:garage" }],
            } : message.view === "garage" ? {
              position: "top", appearance: "icon", automatic: false,
              catalog_available: true, automatic_links: [],
              custom_links: [{ title: "Detail", path: "/navbar-fixture/detail", icon: "mdi:door" }],
            } : null;
          },
        };
        const main = document.createElement("home-assistant-main");
        host.attachShadow({mode: "open"}).append(main);
        const shell = main.attachShadow({mode: "open"});
        shell.innerHTML = "<partial-panel-resolver><ha-panel-lovelace></ha-panel-lovelace></partial-panel-resolver>";
        const panel = shell.querySelector("ha-panel-lovelace").attachShadow({mode: "open"});
        const root = document.createElement("hui-root");
        panel.append(root);
        const content = root.attachShadow({mode: "open"});
        content.innerHTML = \`
          <style>
            .header { position: fixed; top: 0; width: 100%; }
            .toolbar { display: flex; align-items: center; height: 56px; }
            hui-view-container { display: block; padding-top: 56px; min-height: 1200px; }
          </style>
          <div><div class="header"><slot name="toolbar"><div class="toolbar">
            <button id="menu">Menu</button>
            <ha-tab-group><button>Native tab</button></ha-tab-group>
            <div class="action-items"><button id="overflow">Overflow</button></div>
          </div></slot></div><hui-view-container></hui-view-container></div>
        \`;
        for (const id of ["menu", "overflow"]) {
          const button = content.getElementById(id);
          button.fixtureOriginal = true;
          button.addEventListener("click", () => { document.body.dataset.action = id; });
        }
        await import("/src/startup.ts");
        document.body.dataset.ready = "true";
      </script>`,
    }),
  );
  await page.goto("/navbar-fixture/0");
  await expect(page.locator("body")).toHaveAttribute("data-ready", "true");
}

test("moves the complete native bar and follows a custom link to a different assignment", async ({
  page,
}) => {
  await openDashboard(page, true);
  const root = page.locator("hui-root");
  const header = root.locator(".header");
  await expect(root).toHaveAttribute("data-wzc-navbar", "bottom");
  const box = await header.boundingBox();
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBe(740);
  await expect(root.locator("hui-view-container")).toHaveCSS(
    "padding-bottom",
    "60px",
  );
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-action", "menu");
  await page.getByRole("button", { name: "Overflow" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-action", "overflow");
  await expect(page.getByRole("link", { name: "Front" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.getByRole("link", { name: "Garage" }).click();
  await expect(page).toHaveURL(/\/garage$/);
  await expect(root).toHaveAttribute("data-wzc-navbar", "top");
  const detail = page.getByRole("link", { name: "Detail" });
  await expect(detail).toBeVisible();
  await expect(detail.locator("span")).toHaveCount(0);
  await detail.click();
  await expect(root).not.toHaveAttribute("data-wzc-navbar");
  await expect(page.getByRole("button", { name: "Native tab" })).toBeVisible();
  for (const name of ["Menu", "Overflow"]) {
    expect(
      await page
        .getByRole("button", { name })
        .evaluate((button) => Reflect.get(button, "fixtureOriginal")),
    ).toBe(true);
  }
});

test("a narrow desktop retains the native top bar", async ({ page }) => {
  await openDashboard(page, false);
  await expect(page.locator("hui-root")).not.toHaveAttribute("data-wzc-navbar");
  await expect(page.locator("body")).not.toHaveAttribute("data-device");
  await expect(page.getByRole("button", { name: "Native tab" })).toBeVisible();
});

test("saves a named bar for a single view and phone with a custom link", async ({
  page,
}) => {
  await openAdministration(page, 390, [], [], undefined, {
    revision: 0,
    bars: [],
    dashboards: [
      {
        path: "cameras",
        title: "Cameras",
        views: [{ id: "path:front", title: "Front" }],
      },
    ],
  });
  await page.getByRole("tab", { name: "Dashboard Navbars" }).click();
  await page.getByRole("button", { name: "Add Navbar" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Phone Cameras");
  await page.getByRole("checkbox", { name: "Tablets" }).uncheck();
  await page.getByText("Cameras", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Front", exact: true }).check();
  await page
    .getByRole("combobox", { name: "Appearance" })
    .selectOption("stacked");
  await page.getByRole("button", { name: "Add Custom Link" }).click();
  await page.getByRole("textbox", { name: "Label" }).fill("Garage");
  await page
    .getByRole("textbox", { name: "Home Assistant path" })
    .fill("/cameras/garage");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Navbar settings saved.")).toBeVisible();
  await page.getByRole("button", { name: "Phone Cameras" }).click();
  await expect(page.getByRole("checkbox", { name: "Phones" })).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Tablets" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("textbox", { name: "Home Assistant path" }),
  ).toHaveValue("/cameras/garage");
});
