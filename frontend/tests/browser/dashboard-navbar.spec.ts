import { expect, test, type Page } from "@playwright/test";

import { openAdministration } from "./administration-fixture";

async function openDashboard(
  page: Page,
  mobile: boolean,
  delay = 0,
  keepTop = false,
  fixedAppBar = false,
  dual = false,
  interactions = false,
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
            views: ${dual} ? ["0", "subview", "text", "footer-only"] : ["0", "subview"],
            position: "bottom", keep_top: ${keepTop}, automatic: true,
            catalog_available: true,
            automatic_links: [
              { title: "Front", path: "/navbar-fixture/0", icon: "mdi:camera", show_title: true },
              { title: "Text only", path: "/navbar-fixture/text", icon: "", show_title: false },
            ],
            custom_links: [
              ...(${interactions} ? [{
                title: "Control", icon: "", tap_action: {
                  action: "perform-action", perform_action: "light.turn_on",
                  target: { entity_id: "light.porch" },
                },
                hold_action: { action: "assist", start_listening: false },
                double_tap_action: { action: "navigate", navigation_path: "/navbar-fixture/garage" },
              }, {
                title: "Nothing", icon: "", tap_action: { action: "none" },
              }] : []),
              { title: "Garage", path: "/navbar-fixture/garage", icon: "mdi:garage" },
              ...(${dual} ? [{ title: "Filtered text", path: "/navbar-fixture/text?filter=one", icon: "mdi:filter" }] : []),
              ...Array.from({length: 5}, (_, i) => ({
                title: "Other view " + i, path: "/navbar-fixture/other-" + i, icon: ${dual} ? "mdi:camera" : "",
              })),
            ],
          }, {
            views: ["garage"], position: "top", automatic: false,
            catalog_available: true, automatic_links: [],
            custom_links: [{ title: "Detail", path: "/navbar-fixture/detail", icon: "mdi:door" }],
          }, ...(${dual} ? [{
            views: ["0", "text"], position: "top", automatic: false,
            catalog_available: true, automatic_links: [],
            custom_links: [
              { title: "Top tools", path: "/navbar-fixture/0", icon: "" },
              { title: "Top text", path: "/navbar-fixture/text", icon: "" },
            ],
          }] : [])];
        };
        host.addEventListener("hass-action", ({ detail }) => {
          const actions = JSON.parse(document.body.dataset.haActions || "[]");
          document.body.dataset.haActions = JSON.stringify([...actions, detail]);
        });
        window.hassConnection = Promise.resolve({conn: {sendMessagePromise: reply}});
        await import("/src/features/dashboard-navbar/startup.ts");
        const main = document.createElement("home-assistant-main");
        host.attachShadow({mode: "open"}).append(main);
        const shell = main.attachShadow({mode: "open"});
        shell.innerHTML = "<partial-panel-resolver><ha-panel-lovelace></ha-panel-lovelace></partial-panel-resolver>";
        const panel = shell.querySelector("ha-panel-lovelace").attachShadow({mode: "open"});
        const root = document.createElement(${JSON.stringify(fixedAppBar ? "ha-top-app-bar-fixed" : "hui-root")});
        panel.append(root);
        const content = root.attachShadow({mode: "open"});
        content.innerHTML = \`
          <style>
            :host {
              --safe-area-inset-top: 47px;
              --safe-area-inset-bottom: 34px;
              --app-header-selection-bar-color: rgb(58, 142, 183);
              --app-header-background-color: rgb(248, 243, 237);
              --ha-font-size-m: 16px;
              background: rgb(161, 105, 151);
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
        if (${fixedAppBar}) {
          document.body.style.margin = "0";
          const header = content.querySelector(".header");
          header.className = "top-app-bar";
          toolbar.className = "row";
          toolbar.querySelector(".action-items").id = "actions";
          const view = content.querySelector("hui-view-container");
          root.append(view);
          const adjust = document.createElement("div");
          adjust.className = "top-app-bar-fixed-adjust";
          adjust.append(document.createElement("slot"));
          content.append(adjust);
          const style = document.createElement("style");
          style.textContent = \`
            :host { display: block; position: relative; height: 100vh; }
            .top-app-bar { position: absolute; top: 0; width: 100%; }
            .row { display: flex; height: 56px; }
            .top-app-bar-fixed-adjust { position: absolute; inset: 56px 0 0; overflow: auto; }
          \`;
          content.append(style);
        }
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
          document.body.dataset.firstInset = getComputedStyle(content.querySelector("hui-view-container") ?? root.querySelector("hui-view-container")).paddingTop;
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

test("dispatches tap, hold, and double tap independently", async ({ page }) => {
  await openDashboard(page, true, 0, false, false, false, true);
  const control = page.getByRole("button", { name: "Control" });
  const body = page.locator("body");

  await control.click();
  await expect(body).toHaveAttribute(
    "data-ha-actions",
    /"action":"tap".*"perform_action":"light.turn_on"/,
  );
  await control.click({ delay: 550 });
  await expect(body).toHaveAttribute(
    "data-ha-actions",
    /"action":"hold".*"action":"assist"/,
  );
  await control.dblclick();
  await expect(body).toHaveAttribute(
    "data-ha-actions",
    /"action":"double_tap".*"navigation_path":"\/navbar-fixture\/garage"/,
  );
  const actions = await body.getAttribute("data-ha-actions");
  expect(
    JSON.parse(actions ?? "[]").map(({ action }: { action: string }) => action),
  ).toEqual(["tap", "hold", "double_tap"]);
  await page.getByRole("button", { name: "Nothing" }).click();
  await expect(body).toHaveAttribute("data-ha-actions", actions ?? "");
});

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
    "padding-top",
    "47px",
  );
  const sample = await page.screenshot({
    clip: { x: 10, y: 10, width: 1, height: 1 },
  });
  expect(
    await page.evaluate(
      async (imageUrl) => {
        const img = new Image();
        img.src = imageUrl;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1;
        const context = canvas.getContext("2d")!;
        context.drawImage(img, 0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      },
      `data:image/png;base64,${sample.toString("base64")}`,
    ),
  ).toEqual([248, 243, 237, 255]);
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
  await expect(textOnly).toHaveCSS("font-size", "16px");
  const iconOnly = page.getByRole("link", { name: "Garage", exact: true });
  await expect(iconOnly.locator("ha-icon")).toHaveCount(1);
  await expect(iconOnly).toHaveText("");
  const front = page.getByRole("link", { name: "Front", exact: true });
  await expect(front).toHaveText("Front");
  await expect(front.locator("ha-icon")).toHaveCount(1);
  await expect(front).toHaveCSS("font-size", "12px");
  await expect(front).toHaveCSS("flex-direction", "column");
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

test("custom top and bottom bars coexist and each marks only its current link", async ({
  page,
}) => {
  await openDashboard(page, true, 0, false, false, true);
  const root = page.locator("hui-root");
  const top = root.locator('nav[data-wzc-navbar-position="top"]');
  const bottom = root.locator('nav[data-wzc-navbar-position="bottom"]');
  await expect(top.getByRole("link", { name: "Top tools" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(bottom.getByRole("link", { name: "Front" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const footerBox = (await bottom.boundingBox())!;
  expect(footerBox.y + footerBox.height).toBe(740);
  expect(
    await root.evaluate(
      (element) => getComputedStyle(element, "::before").content,
    ),
  ).toBe("none");
  await expect(root.locator("hui-view-container")).toHaveCSS(
    "padding-bottom",
    "82px",
  );
  await expect(top.getByRole("link", { name: "Top tools" })).toHaveCSS(
    "font-size",
    "16px",
  );
  await expect(bottom.getByRole("link", { name: "Front" })).toHaveCSS(
    "font-size",
    "12px",
  );
  await root.evaluate((element) => {
    const staleTab = document.createElement("ha-tab-group-tab");
    staleTab.setAttribute("active", "");
    staleTab.dataset.path = "other-1";
    element.shadowRoot!.querySelector("ha-tab-group")!.append(staleTab);
    history.pushState({}, "", "/navbar-fixture/text?filter=one");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(top.locator('[aria-current="page"]')).toHaveText("Top text");
  await expect(bottom.locator('[aria-current="page"]')).toHaveCount(1);
  await expect(
    bottom.getByRole("link", { name: "Filtered text" }),
  ).toHaveAttribute("aria-current", "page");
  await page.evaluate(() => {
    history.pushState({}, "", "/navbar-fixture/footer-only");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(top).toHaveCount(0);
  await expect(root).toHaveAttribute("data-wzc-navbar", "bottom");
  await expect(
    root.locator('.toolbar nav[data-wzc-navbar-position="bottom"]'),
  ).toBeVisible();
  await expect(bottom.locator('[aria-current="page"]')).toHaveCount(0);
});

test("a separate bottom navbar preserves the native tabs, safe area, and subview Back button", async ({
  page,
}) => {
  await openDashboard(page, true, 0, true);
  const root = page.locator("hui-root");
  await expect(root).toHaveAttribute("data-wzc-navbar", "bottom-added");
  const header = root.locator(".header");
  const bottom = root.locator("nav.wzc-navbar-links");
  await expect(header.locator(".toolbar")).toHaveCSS("height", "56px");
  await expect(root.locator("hui-view-container")).toHaveCSS(
    "padding-top",
    "56px",
  );
  await expect(root.locator("hui-view-container")).toHaveCSS(
    "padding-bottom",
    "82px",
  );
  await expect(page.getByRole("button", { name: "Native tab" })).toBeVisible();
  const bounds = (await bottom.boundingBox())!;
  expect(bounds.y + bounds.height).toBe(740);
  await expect(bottom.getByRole("link", { name: "Garage" })).toBeVisible();
  await page.evaluate(() => {
    history.pushState({}, "", "/navbar-fixture/subview");
    window.dispatchEvent(new Event("location-changed"));
  });
  await expect(header.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(bottom.getByRole("link", { name: "Garage" })).toBeVisible();
  await header.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/0$/);
});

for (const keepTop of [true, false]) {
  test(`single-page Home Assistant panels ${keepTop ? "keep their native header above the added navbar" : "move their native header with the navbar"}`, async ({
    page,
  }) => {
    await openDashboard(page, true, 0, keepTop, true);
    const root = page.locator("ha-top-app-bar-fixed");
    const header = root.locator(".top-app-bar");
    const links = root.locator("nav.wzc-navbar-links");
    await expect(root).toHaveAttribute(
      "data-wzc-navbar",
      keepTop ? "bottom-added" : "bottom",
    );
    expect((await header.boundingBox())!.y).toBe(keepTop ? 0 : 658);
    if (keepTop) {
      const bar = (await links.boundingBox())!;
      expect(bar.y + bar.height).toBe(740);
      await expect(
        page.getByRole("button", { name: "Native tab" }),
      ).toBeVisible();
    } else {
      await expect(header.getByRole("link", { name: "Garage" })).toBeVisible();
    }
    await expect(root.locator(".top-app-bar-fixed-adjust")).toHaveCSS(
      "bottom",
      "82px",
    );
  });
}

test("saves a named bar for a single view and phone with a custom link", async ({
  page,
}) => {
  await openAdministration(page, 390, [], [], undefined, {
    revision: 0,
    bars: [],
    panel_icons: { "/energy": "mdi:lightning-bolt" },
    dashboards: [
      {
        path: "cameras",
        title: "Cameras",
        views: [
          { id: "path:front", title: "Front", path: "/cameras/front" },
          ...Array.from({ length: 6 }, (_, i) => ({
            id: `path:view-${i}`,
            title: `View ${i}`,
            path: `/cameras/view-${i}`,
          })),
        ],
      },
      {
        path: "energy",
        title: "Energy",
        views: [],
        built_in: true,
        single_page: true,
      },
    ],
  });
  await page.getByRole("tab", { name: "Dashboard Navbars" }).click();
  await page.getByRole("button", { name: "Add Navbar" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Phone Cameras");
  await page.getByRole("checkbox", { name: "Tablets" }).uncheck();
  await expect(page.getByRole("group", { name: "Built-in" })).toContainText(
    "Energy",
  );
  await expect(page.getByRole("group", { name: "User-created" })).toContainText(
    "Cameras",
  );
  await page.getByText("Cameras", { exact: true }).click();
  const whole = page.getByRole("checkbox", {
    name: "All views on this dashboard",
  });
  const front = page.getByRole("checkbox", { name: "Front", exact: true });
  expect((await whole.boundingBox())!.x).toBeLessThan(
    (await front.boundingBox())!.x,
  );
  await whole.check();
  await expect(page.getByText("Cameras (7)", { exact: true })).toBeVisible();
  await expect(front).toHaveCount(0);
  await whole.uncheck();
  await page.getByRole("checkbox", { name: "Front", exact: true }).check();
  await expect(
    page.getByRole("checkbox", { name: "Keep Home Assistant’s top bar" }),
  ).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Style" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Position" }).selectOption("top");
  await expect(
    page.getByText("This navbar replaces Home Assistant’s default top navbar."),
  ).toBeVisible();
  await page.getByRole("combobox", { name: "Position" }).selectOption("bottom");
  await page.getByRole("button", { name: "Add Custom Link" }).click();
  const destination = page.locator("ha-form").first();
  const icon = page.locator("ha-icon-picker");
  await destination.evaluate((picker) =>
    picker.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: {
          value: {
            tap_action: { action: "navigate", navigation_path: "/energy" },
          },
        },
      }),
    ),
  );
  await expect(icon).toHaveJSProperty("value", "mdi:lightning-bolt");
  await icon.evaluate((picker) =>
    picker.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: "" } }),
    ),
  );
  await expect(icon).toHaveJSProperty("value", "");
  await expect(icon).toHaveJSProperty("suggestedIcons", ["mdi:lightning-bolt"]);
  await page.getByRole("button", { name: "Restore default icon" }).click();
  await expect(icon).toHaveJSProperty("value", "mdi:lightning-bolt");
  await destination.evaluate((picker) =>
    picker.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: {
          value: {
            tap_action: {
              action: "navigate",
              navigation_path: "/cameras/front",
            },
          },
        },
      }),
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
  await expect(destination).toHaveJSProperty("data", {
    tap_action: { action: "navigate", navigation_path: "/cameras/front" },
  });
  await expect(icon).toHaveJSProperty("value", "mdi:garage");
  const showTitle = page.getByRole("checkbox", { name: "Show icon and title" });
  await expect(showTitle).not.toBeChecked();
  await showTitle.check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Navbar settings saved.")).toBeVisible();
  await row.getByRole("button").click();
  await page.getByRole("button", { name: "Front /cameras/front" }).click();
  await expect(showTitle).toBeChecked();
  await expect(
    page.getByRole("textbox", { name: "Label (optional)" }),
  ).toHaveValue("Front");
  const remove = page.getByRole("button", {
    name: "Delete Navbar",
    exact: true,
  });
  const confirmation = page.getByRole("dialog", { name: "Are you sure?" });
  await remove.click();
  await expect(confirmation).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(remove).toBeFocused();
  await remove.click();
  await confirmation.getByRole("button", { name: "Delete Navbar" }).click();
  await expect(row).toHaveCount(0);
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
    "“Phone bar” already uses the Bottom position on Security / Front for Phones",
  );
  await expect(save).toBeDisabled();
  await page.getByRole("combobox", { name: "Position" }).selectOption("top");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Navbar settings saved.")).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Second bar" }),
  ).toContainText("Top");
});

test("adds optional interactions and keeps valid YAML edits in the navbar draft", async ({
  page,
}) => {
  await openAdministration(page);
  await page.getByRole("tab", { name: "Dashboard Navbars" }).click();
  await page.getByRole("button", { name: "Add Navbar" }).click();
  await page.getByRole("textbox", { name: "Name" }).fill("Quick actions");
  await page.getByRole("radio", { name: "All dashboards" }).check();
  await page.getByRole("button", { name: "Add Custom Link" }).click();
  await expect(page.locator("ha-form")).toHaveCount(1);
  const add = page.locator("ha-button").filter({ hasText: "Add interaction" });
  await add.click();
  await page.locator("ha-button").filter({ hasText: "Hold behavior" }).click();
  await add.click();
  await page
    .locator("ha-button")
    .filter({ hasText: "Double tap behavior" })
    .click();
  await expect(page.locator("ha-form")).toHaveCount(3);
  await expect(add).toHaveCount(0);
  const hold = page.locator("ha-form").nth(1);
  await expect(hold).toHaveJSProperty("data", {
    hold_action: { action: "none" },
  });

  await page.getByRole("button", { name: "Show YAML editor" }).click();
  const yaml = page.locator("ha-yaml-editor");
  const save = page.getByRole("button", { name: "Save", exact: true });
  await yaml.evaluate((editor) =>
    editor.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { isValid: false, errorMsg: "Invalid YAML" },
      }),
    ),
  );
  await expect(page.getByRole("alert")).toHaveText("Invalid YAML");
  await expect(save).toBeDisabled();
  await yaml.evaluate((editor) => {
    const draft = (
      editor as HTMLElement & { defaultValue: Record<string, unknown> }
    ).defaultValue;
    editor.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: {
          isValid: true,
          value: {
            ...draft,
            name: "Edited quick actions",
            links: [
              {
                title: "Voice",
                icon: "mdi:microphone",
                tap_action: { action: "assist" },
                hold_action: { action: "none" },
                double_tap_action: {
                  action: "url",
                  url_path: "https://www.home-assistant.io/",
                },
              },
            ],
          },
        },
      }),
    );
  });
  await page.getByRole("button", { name: "Show visual editor" }).click();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue(
    "Edited quick actions",
  );
  await page.getByRole("button", { name: "Voice" }).click();
  await expect(page.locator("ha-form")).toHaveCount(3);
  await expect(page.locator("ha-form").nth(2)).toHaveJSProperty("data", {
    double_tap_action: {
      action: "url",
      url_path: "https://www.home-assistant.io/",
    },
  });
  await save.click();
  await expect(
    page.getByRole("button", { name: /Edited quick actions/ }),
  ).toBeVisible();
});
