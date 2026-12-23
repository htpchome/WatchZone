import { expect, test, type Page } from "@playwright/test";

async function setup(
  page: Page,
  width: number,
  supported = true,
  stage = "full",
  zoom = false,
  discoverFrigate = false,
  configureOnvif = false,
) {
  await page.setViewportSize({ width, height: 950 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.evaluate(async () => {
    const path = "/src/editor/camera-optics-card-editor.ts";
    await import(path);
  });
  await page.evaluate(
    ({ supported, stage, zoom, discoverFrigate, configureOnvif }) => {
      if (!customElements.get("ha-button"))
        customElements.define(
          "ha-button",
          class extends HTMLElement {
            private readonly _button: HTMLButtonElement;

            constructor() {
              super();
              const root = this.attachShadow({
                mode: "open",
                delegatesFocus: true,
              });
              root.innerHTML = '<button type="button"><slot></slot></button>';
              this._button = root.querySelector("button")!;
            }

            set disabled(value: boolean) {
              this._button.disabled = value;
            }
          },
        );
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
      const baseline = {
        type: "custom:camera-optics-card",
        stage_type: stage,
        cameras: [
          {
            entity_id: "camera.front",
            connection: configureOnvif ? "home_assistant" : "frigate_go2rtc",
            ptz_enabled: true,
            ...(configureOnvif ? { ptz_optical_zoom: true } : {}),
            lights: [{ entity_id: "light.porch" }],
          },
        ],
      };
      const capture = {
        baseline,
        writes: [] as unknown[],
        changes: 0,
        requests: [] as string[],
        thirdCameraGate: undefined as Promise<void> | undefined,
      };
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
      const hass = {
        config: { components: configureOnvif ? ["onvif"] : [] },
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
          "camera.third": {
            entity_id: "camera.third",
            state: "idle",
            attributes: { friendly_name: "Third" },
          },
          "camera.ha_only": {
            entity_id: "camera.ha_only",
            state: "idle",
            attributes: { friendly_name: "HA Only" },
          },
          "sensor.front_review_count": {
            entity_id: "sensor.front_review_count",
            state: "0",
            attributes: {},
          },
        },
        locale: { language: "en" },
        connection: { subscribeMessage: async () => () => undefined },
        callService: async () => undefined,
        hassUrl: (path: string) => path,
        callWS: async (message: { type: string; entity_id?: string }) => {
          capture.requests.push(message.type);
          if (message.type === "config/entity_registry/list_for_display") {
            // Home Assistant 2026.11 accepts only the command type here.
            if (Object.keys(message).length !== 1)
              throw new Error("Invalid entity registry request");
            return {
              entities: discoverFrigate
                ? [
                    { ei: "camera.front", pl: "frigate" },
                    { ei: "camera.third", pl: "frigate" },
                    { ei: "camera.second", pl: "frigate" },
                    { ei: "camera.ha_only", pl: "reolink" },
                    { ei: "camera.hidden_from_user", pl: "frigate" },
                    { ei: "sensor.front_review_count", pl: "frigate" },
                  ]
                : [],
            };
          }
          if (message.type === "camera_optics/ptz/capability") {
            if (message.entity_id === "camera.third" && capture.thirdCameraGate)
              await capture.thirdCameraGate;
            return {
              supported: configureOnvif
                ? message.entity_id === "camera.front_onvif"
                : supported && message.entity_id !== "camera.third",
              pan: supported,
              tilt: supported,
              presets: [],
              zoom: configureOnvif ? false : zoom,
              focus: false,
            };
          }
          if (message.type === "camera_optics/talk/capability")
            return {
              supported: supported && message.entity_id !== "camera.third",
            };
          if (message.type === "camera_optics/live/resolve")
            return { entity_id: "camera.front", parameters: {} };
          return [];
        },
      };
      editor.hass = hass;
      Object.assign(window, {
        restoreMissingFixtureCamera: () => {
          editor.hass = {
            ...hass,
            states: {
              ...hass.states,
              "camera.previous": {
                entity_id: "camera.previous",
                state: "idle",
                attributes: { friendly_name: "Restored" },
              },
            },
          };
        },
      });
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
    { supported, stage, zoom, discoverFrigate, configureOnvif },
  );
  const editor = page.locator("#camera-options-editor");
  await editor
    .locator('wzc-accordion-item[item-key="camera"]')
    .first()
    .locator("summary")
    .click();
  if (!discoverFrigate)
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

test("the camera editor saves and clears a separate ONVIF PTZ entity", async ({
  page,
}) => {
  const { editor, dialog, section } = await setup(
    page,
    1100,
    true,
    "full",
    true,
    false,
    true,
  );
  const options = section("options");
  await options.locator("summary").click();
  await expect(
    options.getByText("No PTZ pan/tilt support reported for this camera."),
  ).toBeVisible();
  const onvif = options.getByRole("group", { name: "ONVIF PTZ Camera" });
  const picker = onvif.locator("ha-selector");
  await expect(picker).toHaveJSProperty("required", false);
  expect(
    await picker.evaluate(
      (element) => (element as HTMLElement & { selector: unknown }).selector,
    ),
  ).toEqual({
    entity: { filter: { domain: "camera", integration: "onvif" } },
  });
  await picker.evaluate((element) =>
    element.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "camera.front_onvif" },
      }),
    ),
  );
  const toggle = options.getByRole("switch", { name: "Enable PTZ Controls" });
  await expect(toggle).toBeChecked();
  await expect(
    options.getByRole("switch", { name: "Use Optical Zoom" }),
  ).toHaveCount(0);
  const rotation = options.getByRole("group", { name: "PTZ Control Rotation" });
  await expect(rotation).toBeVisible();
  const toggleBounds = (await toggle.boundingBox())!;
  const onvifBounds = (await onvif.boundingBox())!;
  const rotationBounds = (await rotation.boundingBox())!;
  expect(onvifBounds.y).toBeGreaterThan(toggleBounds.y + toggleBounds.height);
  expect(onvifBounds.x).toBe(rotationBounds.x);
  await dialog
    .locator('footer ha-button[variant="brand"][appearance="accent"]')
    .click();
  const host = page.locator("#camera-options-host");
  await host.getByText("Save", { exact: true }).click();
  const saved = await host.evaluate(
    (element) =>
      (element as HTMLElement & { _cardConfig: unknown })._cardConfig,
  );
  expect(saved).toMatchObject({
    cameras: [
      {
        entity_id: "camera.front",
        ptz_entity: "camera.front_onvif",
        ptz_enabled: true,
      },
    ],
  });

  await editor.locator('[aria-label="Edit camera: Front"]').click();
  await options.locator("summary").click();
  await expect(picker).toHaveJSProperty("value", "camera.front_onvif");
  await picker.evaluate((element) =>
    element.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: undefined } }),
    ),
  );
  await expect(picker).toHaveJSProperty("value", undefined);
  await expect(
    options.getByText("No PTZ pan/tilt support reported for this camera."),
  ).toBeVisible();
  await dialog
    .locator('footer ha-button[variant="brand"][appearance="accent"]')
    .click();
  await host.getByText("Save", { exact: true }).click();
  const [camera] = await host.evaluate(
    (element) =>
      (element as HTMLElement & { _cardConfig: { cameras: unknown[] } })
        ._cardConfig.cameras,
  );
  expect(camera).toMatchObject({
    entity_id: "camera.front",
    ptz_enabled: true,
  });
  expect(camera).not.toHaveProperty("ptz_entity");
});

test("replacing a configured camera re-detects its source and controls", async ({
  page,
}) => {
  const { editor, dialog, section } = await setup(
    page,
    1100,
    true,
    "full",
    false,
    true,
  );
  await editor.evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      cameras: [
        {
          entity_id: "camera.front",
          connection: "frigate_go2rtc",
          frigate_stream: "front_sub",
          ptz_enabled: true,
          two_way_talk_enabled: true,
        },
      ],
    });
  });
  await editor.locator('[aria-label="Edit camera: Front"]').click();
  const cameraPicker = section("camera").locator('ha-selector[label="Camera"]');
  const connection = section("connection");
  const update = dialog.locator(
    'footer ha-button[variant="brand"][appearance="accent"] button',
  );
  const host = page.locator("#camera-options-host");
  const selectCamera = (entityId: string) =>
    cameraPicker.evaluate(
      (element, value) =>
        element.dispatchEvent(
          new CustomEvent("value-changed", { detail: { value } }),
        ),
      entityId,
    );
  const savedCameras = () =>
    host.evaluate(
      (element) =>
        (element as HTMLElement & { _cardConfig: { cameras: unknown[] } })
          ._cardConfig.cameras,
    );

  await selectCamera("camera.ha_only");
  await expect(connection).toContainText("Home Assistant");
  await selectCamera("camera.front");
  await expect(connection).toContainText("Frigate go2rtc");
  await expect(update).toBeDisabled();
  await selectCamera("camera.ha_only");
  await expect(update).toBeEnabled();
  await update.click();
  await host.getByText("Save", { exact: true }).click();
  const homeAssistantCamera = {
    entity_id: "camera.ha_only",
    ptz_enabled: true,
    two_way_talk_enabled: true,
  };
  expect(await savedCameras()).toEqual([homeAssistantCamera]);

  await editor.locator('[aria-label="Edit camera: HA Only"]').click();
  await selectCamera("camera.second");
  await expect(connection).toContainText("Frigate go2rtc");
  await expect(update).toBeEnabled();
  await update.click();
  await host.getByText("Save", { exact: true }).click();
  const frigateCamera = {
    entity_id: "camera.second",
    connection: "frigate_go2rtc",
    ptz_enabled: true,
    two_way_talk_enabled: true,
  };
  expect(await savedCameras()).toEqual([frigateCamera]);

  await editor.getByRole("button", { name: "Add camera", exact: true }).click();
  await selectCamera("camera.ha_only");
  await expect(connection).toContainText("Home Assistant");
  await update.click();
  await host.getByText("Save", { exact: true }).click();
  expect(await savedCameras()).toEqual([frigateCamera, homeAssistantCamera]);
});

test("Frigate import selects unconfigured cameras and reports completed capability checks", async ({
  page,
}) => {
  const { editor } = await setup(page, 1100, true, "full", false, true);
  await expect(
    editor.getByText("1 of 3 configured on this card"),
  ).toBeVisible();
  await expect(
    editor.getByRole("button", { name: "Add camera", exact: true }),
  ).toBeEnabled();
  await page.evaluate(() => {
    const { cameraOptionsCapture } = window as unknown as {
      cameraOptionsCapture: { thirdCameraGate?: Promise<void> };
    };
    cameraOptionsCapture.thirdCameraGate = new Promise<void>((resolve) => {
      Object.assign(window, { finishThirdCameraCheck: resolve });
    });
  });
  const importCameras = editor.getByRole("button", {
    name: "Add Frigate cameras",
  });
  await importCameras.click();
  const picker = editor.getByRole("group", { name: "Choose Frigate cameras" });
  await expect(picker.getByRole("checkbox")).toHaveCount(3);
  await picker.getByRole("checkbox", { name: "Second", exact: false }).check();
  await expect(
    picker.getByRole("button", { name: "Add selected (1)" }),
  ).toBeEnabled();
  await picker.getByRole("button", { name: "Cancel" }).click();
  await expect(editor.locator(".camera-list-heading")).toContainText(
    "1 of 12 configured",
  );
  await importCameras.click();
  await picker.getByRole("checkbox", { name: "Select all" }).check();
  await picker.getByRole("button", { name: "Add selected (2)" }).click();
  await expect(editor.getByRole("progressbar")).toHaveJSProperty("value", 1);
  await expect(
    editor.getByText("Checking camera capabilities · 1 of 2 complete"),
  ).toBeVisible();
  await expect(editor.locator(".camera-list-heading")).toContainText(
    "1 of 12 configured",
  );
  await page.evaluate(() =>
    (
      window as unknown as { finishThirdCameraCheck(): void }
    ).finishThirdCameraCheck(),
  );
  await expect(editor.locator(".camera-list-heading")).toContainText(
    "3 of 12 configured",
  );
  await expect(
    editor.getByText("3 of 3 configured on this card"),
  ).toBeVisible();
  await expect(importCameras).toBeDisabled();
  await page
    .locator("#camera-options-host")
    .getByText("Save", { exact: true })
    .click();
  const cameras = await page
    .locator("#camera-options-host")
    .evaluate(
      (element) =>
        (element as HTMLElement & { _cardConfig: { cameras: unknown[] } })
          ._cardConfig.cameras,
    );
  expect(cameras).toEqual([
    expect.objectContaining({
      entity_id: "camera.front",
      connection: "frigate_go2rtc",
      ptz_enabled: true,
    }),
    {
      entity_id: "camera.second",
      connection: "frigate_go2rtc",
      ptz_enabled: true,
      two_way_talk_enabled: true,
    },
    { entity_id: "camera.third", connection: "frigate_go2rtc" },
  ]);
});

test("camera settings flags missing entities and keeps Frigate import hidden for Home Assistant cameras", async ({
  page,
}) => {
  const { editor, dialog } = await setup(page, 390);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await editor.evaluate((element) => {
    (element as HTMLElement & { setConfig(config: unknown): void }).setConfig({
      type: "custom:camera-optics-card",
      cameras: [
        { entity_id: "camera.front" },
        { entity_id: "camera.previous", title: "Previous" },
      ],
    });
  });
  const missingTile = editor.locator('[item-key="camera.previous"]');
  const warning = missingTile.getByText("Unknown entity · camera.previous");
  await expect(warning).toBeVisible();
  await expect(
    editor.locator("wzc-sortable-tile[data-missing-camera]"),
  ).toHaveCount(1);
  await page.evaluate(() =>
    (
      window as unknown as { restoreMissingFixtureCamera(): void }
    ).restoreMissingFixtureCamera(),
  );
  await expect(warning).toHaveCount(0);
  await expect(
    editor.getByRole("button", { name: "Add camera", exact: true }),
  ).toBeEnabled();
  await expect(
    editor.getByRole("heading", { name: "Frigate cameras" }),
  ).toHaveCount(0);
});

test("an individually added Frigate camera defaults to Frigate and accepts a source override", async ({
  page,
}) => {
  const { editor, dialog, section } = await setup(
    page,
    1100,
    true,
    "full",
    false,
    true,
  );
  await editor.getByRole("button", { name: "Add camera", exact: true }).click();
  await section("camera")
    .locator('ha-selector[label="Camera"]')
    .evaluate((element) =>
      element.dispatchEvent(
        new CustomEvent("value-changed", {
          detail: { value: "camera.second" },
        }),
      ),
    );
  await section("connection").locator("summary").click();
  const source = section("connection").locator(
    'ha-selector[label="Connection"]',
  );
  await expect(source).toHaveJSProperty("value", "frigate_go2rtc");
  await section("options").locator("summary").click();
  await expect(
    section("options").getByRole("switch", { name: "Enable PTZ Controls" }),
  ).toBeChecked();
  await expect(
    section("options").getByRole("switch", { name: "Enable Two-Way Talk" }),
  ).toBeChecked();
  await section("connection").locator("summary").click();
  await source.evaluate((element) =>
    element.dispatchEvent(
      new CustomEvent("value-changed", { detail: { value: "home_assistant" } }),
    ),
  );
  await expect(source).toHaveJSProperty("value", "home_assistant");
  await dialog
    .locator('footer ha-button[variant="brand"][appearance="accent"]')
    .click();
  await expect(
    editor.locator(".camera-tile-copy").filter({ hasText: "Second" }),
  ).toContainText("Low-Latency HLS");
});

for (const width of [390, 1100]) {
  test(`camera options pin Camera and persist PTZ settings at ${width}px`, async ({
    page,
  }) => {
    const { editor, dialog, section } = await setup(
      page,
      width,
      true,
      "full",
      true,
    );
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
    await expect(section("options").locator(".camera-option")).toHaveCount(5);
    const opticalZoom = section("options").getByRole("switch", {
      name: "Use Optical Zoom",
    });
    await expect(opticalZoom).not.toBeChecked();
    await opticalZoom.check();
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
            _cardConfig: {
              cameras: { ptz_rotation?: number; ptz_optical_zoom?: boolean }[];
            };
          }
        )._cardConfig,
    );
    expect(saved.cameras[0]!.ptz_rotation).toBe(90);
    expect(saved.cameras[0]!.ptz_optical_zoom).toBe(true);
    await editor.locator('[aria-label="Edit camera: Front"]').click();
    await section("options").locator("summary").click();
    await expect(
      section("options").getByRole("radio", { name: "90°", exact: true }),
    ).toBeChecked();
    await expect(opticalZoom).toBeChecked();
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
    ).toHaveJSProperty("value", "home_assistant");
    await expect(layout).toBeChecked();
    const removeLens = additional.locator(".remove-additional-camera");
    const confirmation = dialog.getByRole("alertdialog");
    await removeLens.click();
    await expect(confirmation).toContainText("as this camera’s second lens?");
    await expect(dialog).toHaveAttribute("open");
    await confirmation.getByText("Cancel", { exact: true }).click();
    await expect(confirmation).toBeHidden();
    await expect(removeLens).toBeVisible();
    await removeLens.click();
    await confirmation.locator('ha-button[variant="danger"]').click();
    await expect(confirmation).toBeHidden();
    await expect(additional.locator(".add-additional-camera")).toBeVisible();
    await expect(additional.locator(".additional-camera-settings")).toHaveCount(
      0,
    );
    await dialog
      .locator(':scope > form > footer ha-button[appearance="plain"]')
      .click();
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
      .locator("ha-dropdown")
      .evaluate((node) =>
        node.dispatchEvent(
          new CustomEvent("wa-select", { detail: { item: { value: "icon" } } }),
        ),
      );
    await workspace.locator(".toolbar ha-button").click();
    await expect(dialog).not.toHaveClass(/elements-arranging/);
    await expect(section("camera")).toBeVisible();
    await expect(workspace.locator(".canvas [data-element-id]")).toBeVisible();
    await expect(
      workspace.locator(".canvas wzc-camera-controls"),
    ).toBeVisible();
    await expect(workspace.locator(".canvas wzc-camera-view")).toHaveJSProperty(
      "connect",
      false,
    );
    await expect(
      workspace.locator(
        ".canvas [data-module-type=reviews], .canvas [data-module-type=exports]",
      ),
    ).toHaveCount(0);
    const bounds = (await dialog.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await workspace.locator(".toolbar ha-button").click();
    await expect(workspace.locator(".canvas")).toBeHidden();
    await workspace.locator(".back-to-list").click();
    await expect(workspace.locator(".layers")).toBeVisible();
    await expect(dialog.locator(":scope > form > footer")).toBeVisible();
    await expect(section("camera")).toBeVisible();
    await dialog
      .locator(':scope > form > footer ha-button[appearance="plain"]')
      .click();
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

for (const stage of ["camera_only", "minimal_camera_only"]) {
  test(`positioning uses ${stage} camera controls without live or activity loading`, async ({
    page,
  }) => {
    const { section } = await setup(page, 800, true, stage);
    const elements = section("home-assistant-elements");
    await elements.locator("summary").click();
    const workspace = elements.locator("wzc-camera-elements-editor");
    await workspace.locator(".toolbar ha-button").click();
    const preview = workspace.locator("wzc-camera-elements-preview");
    await expect(preview).toHaveJSProperty("preview", true);
    if (stage === "camera_only") {
      const snapshot = preview.locator(
        'wzc-camera-controls [data-control="snapshot"]',
      );
      const more = preview.locator("wzc-camera-controls .more-toggle");
      await expect(snapshot).toBeAttached();
      await expect
        .poll(
          async () => (await snapshot.isVisible()) || (await more.isVisible()),
        )
        .toBe(true);
      await expect(preview.locator("wzc-carousel-frame")).toBeVisible();
      await expect(preview.locator("wzc-camera")).toHaveJSProperty(
        "startAlertTakeoverOn",
        false,
      );
      await expect(preview.locator("wzc-camera-view")).toHaveJSProperty(
        "connect",
        false,
      );
    } else {
      await expect(preview.locator("wzc-camera-minimal")).toBeVisible();
      await expect(preview.locator(".menu-toggle:visible")).toBeVisible();
      await expect(preview.locator(".controls:visible")).toBeVisible();
    }
    const requests = await page.evaluate(
      () =>
        (window as unknown as { cameraOptionsCapture: { requests: string[] } })
          .cameraOptionsCapture.requests,
    );
    expect(
      requests.filter((type) =>
        /(?:reviews|recordings|exports|live\/resolve|live\/start)/.test(type),
      ),
    ).toEqual([]);
  });
}

test("positioning follows the selected lens inside the pending camera draft", async ({
  page,
}) => {
  const { editor, section } = await setup(page, 900, true, "camera_only");
  const second = section("additional-camera");
  await second.locator("summary").first().click();
  await second.locator(".add-additional-camera").click();
  await second.locator('ha-selector[label="Second Lens"]').evaluate((node) =>
    node.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: "camera.second" },
      }),
    ),
  );
  await section("home-assistant-elements").locator("summary").click();
  const workspace = editor.locator("wzc-camera-elements-editor");
  await workspace.locator(".toolbar ha-button").click();
  const views = workspace.locator("wzc-camera-view");
  await expect(views.first()).toHaveJSProperty("entityId", "camera.front");
  await editor.locator(".elements-lens-selector select").selectOption("lens");
  await expect(views.first()).toHaveJSProperty("entityId", "camera.second");
  await expect(views.first()).toHaveJSProperty("connect", false);
  await expect(workspace.locator(".canvas")).toBeVisible();
});
