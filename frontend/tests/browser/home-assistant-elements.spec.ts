import { expect, test, type Page } from "@playwright/test";
import { installElementsDialogFixture } from "./ha-elements-dialog-fixture";

async function install(page: Page, width = 1100) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    class NativeEditor extends HTMLElement {
      config: Record<string, unknown> = {};
      setConfig(config: Record<string, unknown>) {
        this.config = config;
      }
    }
    class NativeIcon extends HTMLElement {
      config: Record<string, unknown> = {};
      hass?: unknown;
      delegatedActions = false;
      static async getConfigElement() {
        return document.createElement("test-native-picture-editor");
      }
      setConfig(config: Record<string, unknown>) {
        this.config = config;
        this.textContent =
          config.name === null
            ? "●"
            : String(config.entity ?? config.icon ?? config.type);
        this.style.cssText =
          "display:block;background:#ffd600;color:#111;padding:8px;min-width:32px;min-height:32px;box-sizing:border-box";
      }
      connectedCallback() {
        this.tabIndex = 0;
        this.onclick = () =>
          this.dispatchEvent(
            new CustomEvent("hass-action", {
              detail: { config: this.config, action: "tap" },
              bubbles: true,
              composed: true,
            }),
          );
      }
    }
    customElements.define("test-native-picture-editor", NativeEditor);
    customElements.define("test-native-picture-icon", NativeIcon);
    for (const type of [
      "state-badge",
      "state-icon",
      "state-label",
      "icon",
      "image",
      "conditional",
      "service-button",
    ])
      customElements.define(`hui-${type}-element`, class extends NativeIcon {});
    Object.assign(window, {
      loadCardHelpers: async () => ({
        createHuiElement: (config: Record<string, unknown>) => {
          const node = document.createElement(
            "test-native-picture-icon",
          ) as NativeIcon;
          node.setConfig(config);
          return node;
        },
      }),
      elementActions: 0,
    });
    document.addEventListener("hass-action", () => {
      const state = window as unknown as Window & { elementActions: number };
      state.elementActions++;
    });
    const path = "/src/editor/home-assistant-elements.ts";
    await import(path);
    const editor = document.createElement(
      "wzc-camera-elements-editor",
    ) as HTMLElement & { value: unknown; hass: unknown; entityId: string };
    editor.id = "elements-editor";
    editor.entityId = "camera.front";
    editor.style.cssText =
      "display:block;max-width:1050px;padding:12px;--wzc-color-surface:#fff;--wzc-color-text-1:#111;--wzc-color-border:#888;--wzc-color-primary:#009fbd;--wzc-camera-stage:#222";
    editor.value = {
      visibility: "always",
      elements: [
        {
          id: "badge",
          type: "state-badge",
          entity: "sensor.temperature",
          style: { left: "50%", top: "50%" },
        },
      ],
    };
    const changes: unknown[] = [];
    editor.addEventListener("wzc-elements-change", (event) =>
      changes.push((event as CustomEvent).detail),
    );
    Object.assign(window, { elementChanges: changes });
    document.body.replaceChildren(editor);
  });
  await installElementsDialogFixture(page);
  return page.locator("#elements-editor");
}

for (const width of [390, 1100]) {
  test(`arrange elements without entity actions; keyboard and tap placement at ${width}px`, async ({
    page,
  }) => {
    const editor = await install(page, width);
    await editor.locator(".toolbar ha-button").click();
    const canvas = editor.locator(".canvas");
    const badge = canvas.locator('[data-element-id="badge"]');
    await expect(badge).toBeVisible();
    await badge.click();
    await badge.focus();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() =>
        badge.evaluate((node) =>
          Number.parseFloat((node as HTMLElement).style.left),
        ),
      )
      .toBe(51);
    const rect = (await canvas.boundingBox())!;
    await canvas.click({
      position: { x: rect.width * 0.25, y: rect.height * 0.75 },
    });
    await expect
      .poll(() =>
        badge.evaluate((node) =>
          Math.abs(Number.parseFloat((node as HTMLElement).style.left) - 25),
        ),
      )
      .toBeLessThan(0.5);
    await expect
      .poll(() =>
        badge.evaluate((node) =>
          Math.abs(Number.parseFloat((node as HTMLElement).style.top) - 75),
        ),
      )
      .toBeLessThan(0.5);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as Window & { elementActions: number })
            .elementActions,
      ),
    ).toBe(0);
    expect(
      await page.evaluate(
        () => document.querySelectorAll("dialog[open]").length,
      ),
    ).toBe(0);
  });
}

test("pointer dragging preserves native configuration without firing entity actions", async ({
  page,
}) => {
  const editor = await install(page);
  await editor.locator(".toolbar ha-button").click();
  await editor.locator(".layers .select").click();
  const badge = editor.locator('.canvas [data-element-id="badge"]');
  await expect(badge).toBeVisible();
  const rect = (await badge.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    rect.x + rect.width / 2 + 60,
    rect.y + rect.height / 2 + 20,
    { steps: 5 },
  );
  await page.mouse.up();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as Window & { elementActions: number })
          .elementActions,
    ),
  ).toBe(0);
  const changed = await page.evaluate(() =>
    (
      window as unknown as Window & {
        elementChanges: {
          value: { elements: { style: { left: string } }[] };
        }[];
      }
    ).elementChanges.at(-1),
  );
  expect(changed?.value.elements[0]?.style.left).not.toBe("50%");
});

test("shared native layer keeps placement during zoom and follows existing visibility", async ({
  page,
}) => {
  await install(page);
  await page.evaluate(async () => {
    const layer = document.createElement(
      "wzc-camera-elements",
    ) as HTMLElement & { settings: unknown; editing: boolean };
    layer.id = "runtime-elements";
    layer.settings = {
      visibility: "controls",
      elements: [
        {
          id: "icon",
          type: "icon",
          icon: "mdi:lightbulb",
          style: { left: "25%", top: "75%" },
        },
      ],
    };
    const surface = document.createElement("div");
    surface.style.cssText =
      "position:relative;width:500px;height:300px;background:#222";
    surface.innerHTML =
      '<div id="video-plane" style="position:absolute;inset:0"></div>';
    surface.append(layer);
    document.body.replaceChildren(surface);
  });
  const icon = page.locator('#runtime-elements [data-element-id="icon"]');
  await expect(icon).toBeVisible();
  const before = await icon.boundingBox();
  await page.locator("#video-plane").evaluate((node) => {
    (node as HTMLElement).style.transform = "scale(2)";
  });
  expect(await icon.boundingBox()).toEqual(before);
  await icon.click();
  expect(
    await page.evaluate(
      () =>
        (window as unknown as Window & { elementActions: number })
          .elementActions,
    ),
  ).toBe(1);
  await page.locator("#runtime-elements").evaluate((node) => {
    (node as HTMLElement & { overlayVisible: boolean }).overlayVisible = false;
  });
  await expect(icon).toBeHidden();
});

test("one per-camera configuration reaches Full, Camera Only and Minimal presentations", async ({
  page,
}) => {
  await install(page);
  await page.evaluate(() => {
    const card = document.createElement("camera-optics-card") as HTMLElement & {
      setConfig(config: unknown): void;
      hass: unknown;
    };
    card.id = "runtime-card";
    card.style.cssText = "display:block;width:700px";
    card.hass = {
      config: { time_zone: "UTC" },
      states: {
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front" },
        },
        "light.porch": {
          entity_id: "light.porch",
          state: "on",
          attributes: {},
        },
      },
      hassUrl: (path: string) => path,
      connection: {
        subscribeMessage: async (
          callback: (value: unknown) => void,
          message: Record<string, unknown>,
        ) => {
          if (message.type === "camera_optics/camera/runtime/subscribe")
            callback({
              entity_id: message.entity_id,
              available: true,
              supported: true,
              suspended: false,
              resume_at: null,
            });
          return () => undefined;
        },
      },
      callService: async () => undefined,
      callWS: async (message: Record<string, unknown>) =>
        message.type === "camera_optics/live/camera/ready"
          ? { ready: false }
          : String(message.type).endsWith("/dates")
            ? { dates: [] }
            : undefined,
    };
    document.body.replaceChildren(card);
  });
  for (const stage of ["full", "camera_only", "minimal_camera_only"]) {
    await page.locator("#runtime-card").evaluate((node, stage) => {
      (node as HTMLElement & { setConfig(config: unknown): void }).setConfig({
        type: "custom:camera-optics-card",
        card_height_mode: "auto",
        stage_type: stage,
        cameras: [
          {
            entity_id: "camera.front",
            home_assistant_elements: {
              visibility: "always",
              elements: [
                {
                  id: "porch",
                  type: "state-icon",
                  entity: "light.porch",
                  style: { left: "25%", top: "75%" },
                },
              ],
            },
          },
        ],
      });
    }, stage);
    await expect(
      page.locator(
        '#runtime-card wzc-camera-elements [data-element-id="porch"]',
      ),
    ).toBeVisible();
    await expect(
      page.locator("#runtime-card wzc-camera-elements:visible"),
    ).toHaveCount(1);
  }
});

test.describe("touch placement", () => {
  test.use({ hasTouch: true });
  test("selects and places without operating the underlying entity", async ({
    page,
  }) => {
    const editor = await install(page, 390);
    await editor.locator(".toolbar ha-button").tap();
    const badge = editor.locator('.canvas [data-element-id="badge"]');
    await badge.tap();
    const canvas = (await editor.locator(".canvas").boundingBox())!;
    await page.touchscreen.tap(
      canvas.x + canvas.width * 0.25,
      canvas.y + canvas.height * 0.75,
    );
    await expect
      .poll(() =>
        badge.evaluate((node) =>
          Math.abs(Number.parseFloat((node as HTMLElement).style.left) - 25),
        ),
      )
      .toBeLessThan(0.5);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as Window & { elementActions: number })
            .elementActions,
      ),
    ).toBe(0);
  });
});

test("elements have explicit edit navigation, empty entity drafts, sortable stacking and confirmed removal", async ({
  page,
}) => {
  const editor = await install(page);
  await editor.locator("ha-dropdown").evaluate((node) =>
    node.dispatchEvent(
      new CustomEvent("wa-select", {
        detail: { item: { value: "state-icon" } },
      }),
    ),
  );
  await expect(editor.locator(".back-to-list")).toHaveText(
    "Back to element list",
  );
  await expect
    .poll(() =>
      editor
        .locator("test-native-picture-editor")
        .evaluate(
          (node) =>
            (node as HTMLElement & { config: { entity: string } }).config
              .entity,
        ),
    )
    .toBe("");
  await editor.locator(".back-to-list").click();
  const tiles = editor.locator("wzc-sortable-tile");
  await expect(tiles).toHaveCount(2);
  await tiles.first().getByRole("button", { name: "Reorder item" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(tiles.first().locator(".select span")).toHaveText("State icon");
  const badge = tiles.filter({ hasText: "State badge" });
  await badge.getByRole("button", { name: "Remove", exact: true }).click();
  const confirmation = editor.getByRole("alertdialog", {
    name: "Are you sure?",
  });
  await expect(confirmation).toBeVisible();
  await confirmation.locator('ha-button[appearance="plain"]').click();
  await expect(confirmation).toBeHidden();
  await expect(tiles).toHaveCount(2);
  await badge.getByRole("button", { name: "Remove", exact: true }).click();
  await confirmation.locator('ha-button[variant="danger"]').click();
  await expect(tiles).toHaveCount(1);
  await expect(confirmation).toBeHidden();
});

test("conditional groups use one sortable child list and confirm child removal", async ({
  page,
}) => {
  const editor = await install(page);
  await editor.locator("ha-dropdown").evaluate((node) =>
    node.dispatchEvent(
      new CustomEvent("wa-select", {
        detail: { item: { value: "conditional" } },
      }),
    ),
  );
  await expect(editor.locator("ha-card-conditions-editor")).toHaveCount(1);
  await expect(editor.locator("test-native-picture-editor")).toHaveCount(0);
  await editor
    .locator("ha-dropdown")
    .evaluate((node) =>
      node.dispatchEvent(
        new CustomEvent("wa-select", { detail: { item: { value: "icon" } } }),
      ),
    );
  await editor.locator(".back-to-list").click();
  await editor
    .locator("wzc-sortable-tile")
    .filter({ hasText: "Conditional" })
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await expect(editor.locator("wzc-sortable-tile")).toHaveCount(1);
  await editor.getByRole("button", { name: "Remove", exact: true }).click();
  const confirmation = editor.getByRole("alertdialog", {
    name: "Are you sure?",
  });
  await expect(confirmation).toBeVisible();
  await confirmation.locator('ha-button[variant="danger"]').click();
  await expect(editor.locator("wzc-sortable-tile")).toHaveCount(0);
  await expect(editor.locator("ha-card-conditions-editor")).toHaveCount(1);
});

test("element rows use native plain styling and never retain a selected fill", async ({
  page,
}) => {
  const editor = await install(page);
  const tile = editor.locator("wzc-sortable-tile").first();
  const appearance = () =>
    tile.evaluate((node) => {
      const surface = node.shadowRoot!.querySelector(".tile")!;
      const style = getComputedStyle(surface);
      return {
        border: style.borderLeftWidth,
        background: style.backgroundColor,
        shadow: style.boxShadow,
      };
    });
  await expect
    .poll(appearance)
    .toEqual({ border: "0px", background: "rgba(0, 0, 0, 0)", shadow: "none" });
  await tile.locator(".select").click();
  await expect(tile.locator(".select")).not.toHaveAttribute("aria-pressed");
  await expect
    .poll(appearance)
    .toEqual({ border: "0px", background: "rgba(0, 0, 0, 0)", shadow: "none" });
  await expect(tile.locator('ha-icon-button[aria-label="Edit"]')).toHaveCount(
    1,
  );
  await expect(tile.locator('ha-icon-button[aria-label="Remove"]')).toHaveCount(
    1,
  );
});
