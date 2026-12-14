import { expect, test, type Page } from "@playwright/test";

async function setup(page: Page, width: number, supported = true) {
  await page.setViewportSize({ width, height: 950 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(
    async ({ supported }) => {
      if (!customElements.get("ha-switch"))
        customElements.define(
          "ha-switch",
          class extends HTMLElement {
            private _checked = false;
            get checked() {
              return this._checked;
            }
            set checked(value: boolean) {
              this._checked = value;
              const input = this.shadowRoot?.querySelector("input");
              if (input) input.checked = value;
            }
            connectedCallback() {
              if (this.shadowRoot) return;
              const root = this.attachShadow({ mode: "open" });
              root.innerHTML =
                '<style>:host{display:block}label{display:flex;align-items:center;width:100%}input{width:46px;height:24px;flex:none}</style><label part="base"><input type="checkbox" role="switch"><span part="label"><slot></slot></span></label>';
              const input = root.querySelector("input")!;
              input.checked = this.checked;
              input.setAttribute(
                "aria-label",
                this.getAttribute("aria-label") ?? "",
              );
              input.onchange = (event) => {
                event.stopPropagation();
                this.checked = input.checked;
                this.dispatchEvent(
                  new Event("change", { bubbles: true, composed: true }),
                );
              };
            }
          },
        );
      const path = "/src/editor/camera-optics-card-editor.ts";
      await import(path);
      const baseline = {
        type: "custom:camera-optics-card",
        cameras: [
          {
            entity_id: "camera.front",
            connection: "frigate_go2rtc",
            ptz_enabled: true,
            lights: [{ entity_id: "light.porch" }],
          },
        ],
      };
      const capture = { baseline, writes: [] as unknown[], changes: 0 };
      Object.assign(window, { cameraOptionsCapture: capture });
      document.addEventListener("context-request", (event) => {
        const request = event as Event & {
          context?: string;
          callback?: (value: unknown) => void;
        };
        if (request.context === "dirtyState")
          request.callback?.({
            setState: (value: unknown) => capture.writes.push(value),
          });
      });
      const editor = document.createElement(
        "camera-optics-card-editor",
      ) as HTMLElement & { setConfig(value: unknown): void; hass: unknown };
      editor.id = "camera-options-editor";
      editor.style.cssText =
        "display:block;--primary-color:#009fcb;--primary-text-color:#222;--secondary-text-color:#555;--divider-color:#bbb;--primary-background-color:#fafafa;--secondary-background-color:#e8e8e8";
      editor.setConfig(baseline);
      editor.hass = {
        states: {
          "camera.front": {
            entity_id: "camera.front",
            state: "idle",
            attributes: { friendly_name: "Front" },
          },
          "camera.second": {
            entity_id: "camera.second",
            state: "idle",
            attributes: { friendly_name: "Second" },
          },
          "light.porch": {
            entity_id: "light.porch",
            state: "on",
            attributes: { friendly_name: "Porch Light" },
          },
        },
        locale: { language: "en" },
        connection: { subscribeMessage: async () => () => undefined },
        callService: async () => undefined,
        hassUrl: (path: string) => path,
        callWS: async (message: { type: string }) => {
          if (message.type === "camera_optics/ptz/capability")
            return {
              supported,
              pan: supported,
              tilt: supported,
              presets: [],
              zoom: false,
              focus: false,
            };
          if (message.type === "camera_optics/talk/capability")
            return { supported };
          if (message.type === "camera_optics/live/resolve")
            return { entity_id: "camera.front", parameters: {} };
          return [];
        },
      };
      editor.addEventListener("config-changed", () => capture.changes++);
      const dialog = Object.assign(
        document.createElement("hui-dialog-edit-card"),
        { _cardConfig: baseline, _updateDirtyState() {} },
      );
      dialog.id = "camera-options-host";
      const root = dialog.attachShadow({ mode: "open" });
      const save = document.createElement("button");
      save.textContent = "Save";
      save.slot = "primaryAction";
      root.append(editor, save);
      document.body.replaceChildren(dialog);
    },
    { supported },
  );
  const editor = page.locator("#camera-options-editor");
  await editor
    .locator('wzc-accordion-item[item-key="camera"]')
    .first()
    .locator("summary")
    .click();
  await editor.locator('[aria-label="Edit camera: Front"]').click();
  return {
    editor,
    dialog: editor.locator(".camera-editor-dialog"),
    section: (key: string) =>
      editor.locator(
        `.camera-dialog-accordion > wzc-accordion-item[item-key="${key}"]`,
      ),
  };
}

for (const width of [390, 1100]) {
  test(`camera options pin Camera and persist PTZ rotation at ${width}px`, async ({
    page,
  }) => {
    const { editor, dialog, section } = await setup(page, width);
    await expect(section("camera").locator("details")).toHaveAttribute(
      "open",
      "",
    );
    await section("options").locator("summary").click();
    await expect(section("camera").locator("details")).toHaveAttribute(
      "open",
      "",
    );
    await expect(section("options").locator("details")).toHaveAttribute(
      "open",
      "",
    );
    await expect(section("options").locator(".camera-option")).toHaveCount(4);
    const radio = section("options").getByRole("radio", {
      name: "90°",
      exact: true,
    });
    await radio.check();
    await expect(radio).toBeChecked();
    await expect(
      section("options").locator(".ptz-rotation-setting"),
    ).toContainText("Up sends Left");
    await section("lights").locator("summary").click();
    await expect(section("camera").locator("details")).toHaveAttribute(
      "open",
      "",
    );
    await expect(section("options").locator("details")).not.toHaveAttribute(
      "open",
      "",
    );
    const light = section("lights").locator(".linked-light-row");
    await expect(light).toHaveCSS("border-left-width", "3px");
    const copy = (await light.locator(".linked-light-copy").boundingBox())!;
    const icon = (await light.locator(".light-icon-selector").boundingBox())!;
    expect(icon.y).toBeGreaterThan(copy.y);
    await expect(section("lights").locator(".add-light")).toContainText(
      "Add second light",
    );
    await expect(
      section("lights").locator('.add-light ha-icon[slot="start"]'),
    ).toHaveCount(1);
    await section("lights").locator(".add-light").click();
    const fields = section("lights").locator(".add-light-field");
    const first = (await fields.nth(0).boundingBox())!;
    const second = (await fields.nth(1).boundingBox())!;
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
    await dialog
      .locator('footer ha-button[variant="brand"][appearance="accent"]')
      .click();
    await page
      .locator("#camera-options-host")
      .getByText("Save", { exact: true })
      .click();
    const saved = await page.locator("#camera-options-host").evaluate(
      (el) =>
        (
          el as HTMLElement & {
            _cardConfig: { cameras: { ptz_rotation?: number }[] };
          }
        )._cardConfig,
    );
    expect(saved.cameras[0]!.ptz_rotation).toBe(90);
    await editor.locator('[aria-label="Edit camera: Front"]').click();
    await section("options").locator("summary").click();
    await expect(
      section("options").getByRole("radio", { name: "90°", exact: true }),
    ).toBeChecked();
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { cameraOptionsCapture: { changes: number } })
            .cameraOptionsCapture.changes,
      ),
    ).toBe(0);
  });

  test(`additional camera opens from a button and keeps its options in the accent panel at ${width}px`, async ({
    page,
  }) => {
    const { dialog, section } = await setup(page, width);
    const additional = section("additional-camera");
    await additional.locator("summary").first().click();
    await expect(
      additional.locator('ha-selector[label="Second Lens"]'),
    ).toHaveCount(0);
    await additional.locator(".add-additional-camera").click();
    await expect(additional.locator(".additional-camera-settings")).toHaveCSS(
      "border-left-width",
      "3px",
    );
    const layout = additional.getByRole("radio", {
      name: "Stacked",
      exact: true,
    });
    await layout.check();
    await additional
      .locator('ha-selector[label="Second Lens"]')
      .evaluate((el) =>
        el.dispatchEvent(
          new CustomEvent("value-changed", {
            detail: { value: "camera.second" },
          }),
        ),
      );
    await expect(
      additional.locator(".secondary-connection-source"),
    ).toHaveJSProperty("value", "frigate_go2rtc");
    await expect(layout).toBeChecked();
    await additional.locator(".remove-additional-camera").click();
    await expect(additional.locator(".add-additional-camera")).toBeVisible();
    await expect(additional.locator(".additional-camera-settings")).toHaveCount(
      0,
    );
    await dialog.locator('footer ha-button[appearance="plain"]').click();
  });
}

for (const width of [390, 1100]) {
  test(`element arrangement uses the existing camera dialog at ${width}px`, async ({
    page,
  }) => {
    const { dialog, section } = await setup(page, width);
    await page.evaluate(() => {
      class NativeElement extends HTMLElement {
        setConfig() {
          this.textContent = "●";
          this.style.cssText = "display:block;padding:10px;background:#009fbd";
        }
      }
      customElements.define("test-native-config-element", NativeElement);
      Object.assign(window, {
        loadCardHelpers: async () => ({
          createHuiElement: () => {
            const node = document.createElement(
              "test-native-config-element",
            ) as NativeElement;
            node.setConfig();
            return node;
          },
        }),
      });
    });
    const elements = section("home-assistant-elements");
    await elements.locator("summary").click();
    const workspace = elements.locator("wzc-camera-elements-editor");
    await expect(workspace).toBeVisible();
    await workspace
      .getByRole("combobox", { name: "Add element" })
      .selectOption("icon");
    await workspace.getByRole("button", { name: "Arrange on camera" }).click();
    await expect(dialog).toHaveClass(/elements-arranging/);
    await expect(section("camera")).toBeHidden();
    await expect(workspace.locator(".canvas [data-element-id]")).toBeVisible();
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await elements.locator("summary").click();
    await expect(workspace.locator(".canvas")).toBeVisible();
    await workspace
      .getByRole("button", { name: "Back to element settings" })
      .click();
    await expect(section("camera")).toBeVisible();
    await dialog.locator('footer ha-button[appearance="plain"]').click();
    await expect(dialog).not.toHaveAttribute("open");
  });
}

test("unavailable PTZ and talk use status pills instead of disabled switches", async ({
  page,
}) => {
  const { section } = await setup(page, 600, false);
  await section("options").locator("summary").click();
  await expect(section("options").locator(".capability-notice")).toHaveText([
    "No PTZ pan/tilt support reported for this camera.",
    "No two-way talk support reported for this camera.",
  ]);
  await expect(section("options").locator(".camera-option")).toHaveCount(2);
  await expect(section("options").locator(".ptz-rotation-setting")).toHaveCount(
    0,
  );
});
