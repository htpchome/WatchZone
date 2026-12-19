import { expect, test, type Page } from "@playwright/test";

import { openAdministration } from "./administration-fixture";

async function openDashboard(
  page: Page,
  mobile: boolean,
  delay = 0,
): Promise<void> {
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
        const reply = async (message) => {
          document.body.dataset.device = message.device;
          await new Promise((resolve) => setTimeout(resolve, ${delay}));
          return [{
            views: ["0", "subview"], position: "bottom", appearance: "stacked", automatic: true,
            catalog_available: true,
            automatic_links: [
              { title: "Front", path: "/navbar-fixture/0", icon: "mdi:camera", show_title: false },
              { title: "Text only", path: "/navbar-fixture/text", icon: "", show_title: false },
            ],
            custom_links: [
              { title: "Garage", path: "/navbar-fixture/garage", icon: "mdi:garage" },
              ...Array.from({length: 5}, (_, i) => ({
                title: "Other view " + i, path: "/navbar-fixture/other-" + i, icon: "",
              })),
            ],
          }, {
            views: ["garage"], position: "top", appearance: "icon", automatic: false,
            catalog_available: true, automatic_links: [],
            custom_links: [{ title: "Detail", path: "/navbar-fixture/detail", icon: "mdi:door" }],
          }];
        };
        window.hassConnection = Promise.resolve({conn: {sendMessagePromise: reply}});
        await import("/src/features/dashboard-navbar/startup.ts");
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
            :host {
              --safe-area-inset-top: 47px;
              --safe-area-inset-bottom: 34px;
              --app-header-selection-bar-color: rgb(58, 142, 183);
            }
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
        const toolbar = content.querySelector(".toolbar");
        const nativeMenu = content.getElementById("menu");
        const nativeTabs = toolbar.querySelector("ha-tab-group");
        const back = document.createElement("ha-icon-button-arrow-prev");
        back.slot = "navigationIcon";
        const backButton = document.createElement("button");
        backButton.textContent = "Back";
        backButton.onclick = () => history.back();
        back.append(backButton);
        const title = document.createElement("div");
        title.className = "main-title";
        title.textContent = "A subview";
        function updateView() {
          if (location.pathname.endsWith("/subview")) {
            nativeMenu.replaceWith(back);
            nativeTabs.replaceWith(title);
          } else if (back.isConnected) {
            back.replaceWith(nativeMenu);
            title.replaceWith(nativeTabs);
          }
        }
        window.addEventListener("location-changed", updateView);
        window.addEventListener("popstate", updateView);
        function sampleFirstFrame() {
          if (getComputedStyle(root).visibility === "hidden") {
            requestAnimationFrame(sampleFirstFrame);
            return;
          }
          document.body.dataset.firstPosition = root.getAttribute("data-wzc-navbar") ?? "native";
          document.body.dataset.firstInset = getComputedStyle(content.querySelector("hui-view-container")).paddingTop;
        }
        customElements.define("hui-root", class extends HTMLElement {});
        requestAnimationFrame(sampleFirstFrame);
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
    "82px",
  );
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-action", "menu");
  await page.getByRole("button", { name: "Overflow" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-action", "overflow");
  await expect(page.getByRole("link", { name: "Front" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const textOnly = page.getByRole("link", { name: "Text only", exact: true });
  await expect(textOnly.locator("ha-icon")).toHaveCount(0);
  await expect(textOnly).toHaveCSS("font-size", "12px");
  const front = page.getByRole("link", { name: "Front", exact: true });
  expect(
    await front.evaluate(
      (link) => getComputedStyle(link, "::after").borderTopColor,
    ),
  ).toBe("rgb(58, 142, 183)");
  const next = root.getByRole("button", { name: "Next", exact: true });
  await expect(next).toBeVisible();
  await next.click();
  const previous = root.getByRole("button", { name: "Previous", exact: true });
  await expect(previous).toBeVisible();
  await previous.click();
  await expect(previous).toBeHidden();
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

test("paints the bottom bar on the first visible frame even with a delayed response", async ({
  page,
}) => {
  await openDashboard(page, true, 120);
  await expect(page.locator("body")).toHaveAttribute(
    "data-first-position",
    "bottom",
  );
  await expect(page.locator("body")).toHaveAttribute(
    "data-first-inset",
    "47px",
  );
});

test("leaves the first frame native when the layout request times out and applies the next view's assignment", async ({
  page,
}) => {
  await openDashboard(page, true, 900);
  await expect(page.locator("body")).toHaveAttribute(
    "data-first-position",
    "native",
  );
  await page.evaluate(async () => {
    await new Promise((resolve) => setTimeout(resolve, 950));
  });
  await expect(page.locator("hui-root")).not.toHaveAttribute("data-wzc-navbar");
  await page.evaluate(() => {
    history.pushState({}, "", "/navbar-fixture/subview");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(page.locator("hui-root")).toHaveAttribute(
    "data-wzc-navbar",
    "bottom",
  );
});

test("preserves the original Back row on an assigned subview", async ({
  page,
}) => {
  await openDashboard(page, true);
  await expect(page.locator("hui-root")).toHaveAttribute(
    "data-wzc-navbar",
    "bottom",
  );
  await page.evaluate(() => {
    history.pushState({}, "", "/navbar-fixture/subview");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(page.locator("hui-root")).toHaveAttribute(
    "data-wzc-navbar",
    "bottom",
  );
  await expect(page.getByText("A subview", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Garage", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/0$/);
  await expect(
    page.getByRole("link", { name: "Front", exact: true }),
  ).toBeVisible();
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
        views: [{ id: "path:front", title: "Front", path: "/cameras/front" }],
      },
    ],
  });
  await page.getByRole("tab", { name: "Dashboard Navbars" }).click();
  await page.getByRole("button", { name: "Add Navbar" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Phone Cameras");
  await page.getByRole("checkbox", { name: "Tablets" }).uncheck();
  await page.getByText("Cameras", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Front", exact: true }).check();
  await page.getByRole("combobox", { name: "Style" }).selectOption("stacked");
  await page.getByRole("button", { name: "Add Custom Link" }).click();
  const destination = page.locator("ha-navigation-picker");
  const icon = page.locator("ha-icon-picker");
  await destination.evaluate((picker) =>
    picker.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: "/cameras/front" } }),
    ),
  );
  await icon.evaluate((picker) =>
    picker.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: "mdi:garage" } }),
    ),
  );
  await expect(
    page.getByRole("textbox", { name: "Label (optional)" }),
  ).toHaveAttribute("placeholder", "Front");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Navbar settings saved.")).toBeVisible();
  const row = page.getByRole("listitem").filter({ hasText: "Phone Cameras" });
  await expect(row).toContainText("Cameras / Front");
  await expect(row).toContainText("Bottom · Phones");
  await row.getByRole("button").click();
  await expect(page.getByRole("checkbox", { name: "Phones" })).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Tablets" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Save", exact: true }),
  ).toHaveCSS("border-radius", "20px");
  await page.getByRole("button", { name: "Front /cameras/front" }).click();
  await expect(destination).toHaveJSProperty("value", "/cameras/front");
  await expect(icon).toHaveJSProperty("value", "mdi:garage");
  await expect(
    page.getByRole("textbox", { name: "Label (optional)" }),
  ).toHaveValue("Front");
});

test("identifies the existing navbar and scope while configuring an overlap", async ({
  page,
}) => {
  await openAdministration(page, 390, [], [], undefined, {
    revision: 0,
    bars: [
      {
        id: "existing",
        name: "Phone bar",
        devices: ["phone"],
        all_dashboards: false,
        assignments: [{ dashboard: "security", view: "path:front" }],
        position: "bottom",
        appearance: "default",
        automatic: true,
        links: [],
      },
    ],
    dashboards: [
      {
        path: "security",
        title: "Security",
        views: [{ id: "path:front", title: "Front" }],
      },
    ],
  });
  await page.getByRole("tab", { name: "Dashboard Navbars" }).click();
  await page.getByRole("button", { name: "Add Navbar" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Second bar");
  await page.getByRole("radio", { name: "All dashboards" }).check();
  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(page.getByRole("alert")).toContainText(
    "“Phone bar” is already assigned to Security / Front on Phones",
  );
  await expect(save).toBeDisabled();
  await page.getByRole("checkbox", { name: "Phones" }).uncheck();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(save).toBeEnabled();
});
