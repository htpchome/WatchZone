import { expect, test, type Page } from "@playwright/test";
import { installElementsDialogFixture } from "./ha-elements-dialog-fixture";

async function install(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await installElementsDialogFixture(page);
  await page.evaluate(async () => {
    const path = "/src/editor/camera-optics-card-editor.ts";
    await import(path);
  });
  await page.evaluate(() => {
    class TargetPicker extends HTMLElement {
      showDialog(params: { apply(target: string): void }) {
        const root = this.attachShadow({ mode: "open" });
        const dialog = document.createElement("ha-dialog") as HTMLElement & {
          open: boolean;
          headerTitle: string;
        };
        dialog.headerTitle = "Choose target";
        const input = document.createElement("input");
        input.setAttribute("aria-label", "Target entity");
        const choose = document.createElement("button");
        choose.textContent = "Apply target";
        choose.onclick = () => {
          params.apply(input.value);
          dialog.open = false;
        };
        dialog.append(input, choose);
        dialog.addEventListener("closed", () =>
          this.dispatchEvent(
            new CustomEvent("dialog-closed", {
              detail: { dialog: this.localName },
              bubbles: true,
              composed: true,
            }),
          ),
        );
        root.append(dialog);
        dialog.open = true;
      }
    }
    customElements.define("test-ha-target-picker", TargetPicker);
    class NativeEditor extends HTMLElement {
      config: Record<string, unknown> = {};
      setCalls = 0;
      pickerDraft = "";
      setConfig(config: Record<string, unknown>) {
        this.setCalls++;
        this.config = config;
        const root = this.shadowRoot ?? this.attachShadow({ mode: "open" });
        const button = document.createElement("button");
        button.textContent = "Add target";
        button.onclick = () => {
          this.pickerDraft = "choosing target";
          this.dispatchEvent(
            new CustomEvent("show-dialog", {
              detail: {
                dialogTag: "test-ha-target-picker",
                dialogImport: async () => undefined,
                dialogParams: {
                  apply: (entityId: string) => {
                    this.config = {
                      ...this.config,
                      target: { entity_id: entityId },
                      data: undefined,
                    };
                    this.dispatchEvent(
                      new CustomEvent("config-changed", {
                        detail: { config: this.config },
                        bubbles: true,
                        composed: true,
                      }),
                    );
                  },
                },
              },
              bubbles: true,
              composed: true,
            }),
          );
        };
        root.replaceChildren(button);
      }
    }
    customElements.define("test-native-action-editor", NativeEditor);
    class NativeAction extends HTMLElement {
      setConfig() {
        this.textContent = "Action";
      }
      static async getConfigElement() {
        return document.createElement("test-native-action-editor");
      }
    }
    customElements.define("hui-service-button-element", NativeAction);
    Object.assign(window, {
      loadCardHelpers: async () => ({
        createHuiElement: () =>
          document.createElement("hui-service-button-element"),
      }),
    });
    const editor = document.createElement(
      "camera-optics-card-editor",
    ) as HTMLElement & { setConfig(config: unknown): void; hass: unknown };
    editor.id = "modal-camera-editor";
    editor.setConfig({
      type: "custom:camera-optics-card",
      cameras: [
        {
          entity_id: "camera.front",
          lights: [{ entity_id: "light.porch" }],
          home_assistant_elements: {
            elements: [
              {
                id: "porch",
                type: "action-button",
                action: "light.turn_on",
                title: "Porch",
                style: { left: "50%", top: "50%" },
              },
            ],
          },
        },
      ],
    });
    editor.hass = {
      states: {
        "light.porch": {
          entity_id: "light.porch",
          state: "off",
          attributes: { friendly_name: "Porch light" },
        },
        "camera.front": {
          entity_id: "camera.front",
          state: "idle",
          attributes: { friendly_name: "Front" },
        },
      },
      connection: { subscribeMessage: async () => () => undefined },
      callWS: async () => ({ supported: false }),
      callService: async () => undefined,
      hassUrl: (path: string) => path,
    };
    const outer = document.createElement("hui-dialog-edit-card");
    const surface = document.createElement("ha-dialog") as HTMLElement & {
      open: boolean;
      headerTitle: string;
    };
    surface.id = "ha-card-editor-surface";
    surface.headerTitle = "Card configuration";
    surface.append(editor);
    outer.attachShadow({ mode: "open" }).append(surface);
    document.body.replaceChildren(outer);
    surface.open = true;
  });
  const editor = page.locator("#modal-camera-editor");
  await editor
    .locator('wzc-accordion-item[item-key="camera"]')
    .first()
    .locator("summary")
    .click();
  await editor.locator('[aria-label="Edit camera: Front"]').click();
  const camera = editor.locator(".camera-editor-dialog");
  await expect(camera).toHaveAttribute("open");
  await camera
    .locator('wzc-accordion-item[item-key="home-assistant-elements"]')
    .locator("summary")
    .click();
  const elements = camera.locator("wzc-camera-elements-editor");
  await expect(elements.locator("wzc-sortable-tile")).toHaveCount(1);
  return { editor, camera, elements };
}

for (const width of [390, 1100]) {
  test(`HA target picker opens above the camera draft and returns without resetting its editor at ${width}px`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const { camera, elements } = await install(page, width);
    await elements.locator('.tile-action[aria-label="Edit"]').click();
    const native = elements.locator("test-native-action-editor");
    await expect(native).toBeVisible();
    const baselineCalls = await native.evaluate(
      (node) => (node as HTMLElement & { setCalls: number }).setCalls,
    );
    for (let round = 0; round < 2; round++) {
      await native.getByRole("button", { name: "Add target" }).click();
      const picker = page.locator("body > test-ha-target-picker");
      await expect(picker.getByRole("dialog")).toBeVisible();
      await expect(camera).not.toHaveAttribute("open");
      await expect(native).toHaveJSProperty("pickerDraft", "choosing target");
      if (round === 0) {
        await picker
          .getByRole("textbox", { name: "Target entity" })
          .fill("light.porch");
        await picker.getByRole("button", { name: "Apply target" }).click();
      } else
        await picker
          .getByRole("button", { name: "Close", exact: true })
          .click();
      await expect(picker).toHaveCount(0);
      await expect(camera).toHaveAttribute("open");
      await expect(page.locator("#ha-card-editor-surface")).toHaveJSProperty(
        "open",
        true,
      );
      await expect(native).toBeVisible();
      await expect(native).toHaveJSProperty("setCalls", baselineCalls + 1);
      await expect
        .poll(() =>
          native.evaluate(
            (node) =>
              (node as HTMLElement & { config: { target?: unknown } }).config
                .target,
          ),
        )
        .toEqual({ entity_id: "light.porch" });
    }
    expect(errors).toEqual([]);
  });
  test(`element removal keeps Edit Camera open at ${width}px`, async ({
    page,
  }) => {
    const { editor, camera, elements } = await install(page, width);
    const remove = elements.locator('.tile-action[aria-label="Remove"]');
    const confirmation = elements.getByRole("alertdialog", {
      name: "Are you sure?",
    });
    await remove.click();
    await expect(confirmation).toBeVisible();
    await expect(camera).toHaveAttribute("open");
    await expect(camera.locator(":scope > form > header")).toBeVisible();
    await expect(elements.locator("wzc-sortable-tile")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(confirmation).toBeHidden();
    await expect(camera).toHaveAttribute("open");
    await expect(elements.locator("wzc-sortable-tile")).toHaveCount(1);
    await remove.click();
    await expect(confirmation).toBeVisible();
    await confirmation.locator('ha-button[variant="danger"]').click();
    await expect(confirmation).toBeHidden();
    await expect(camera).toHaveAttribute("open");
    await expect(elements.locator("wzc-sortable-tile")).toHaveCount(0);
    const update = camera.locator(
      ':scope > form > footer ha-button[variant="brand"][appearance="accent"]',
    );
    await expect(update).not.toHaveJSProperty("disabled", true);
    await update.click();
    await expect(camera).not.toHaveAttribute("open");
    await expect(editor).toBeVisible();
  });
}

test("linked light confirmation stays above the camera draft", async ({
  page,
}) => {
  const { camera } = await install(page, 1100);
  await camera.locator('wzc-accordion-item[item-key="lights"] summary').click();
  const remove = camera.locator(".remove-light");
  const confirmation = camera.getByRole("alertdialog");
  await remove.click();
  await expect(confirmation).toContainText("Porch light");
  await expect(camera).toHaveAttribute("open");
  await confirmation.getByText("Cancel", { exact: true }).click();
  await expect(confirmation).toBeHidden();
  await expect(remove).toBeVisible();
  await remove.click();
  await confirmation.locator('ha-button[variant="danger"]').click();
  await expect(confirmation).toBeHidden();
  await expect(remove).toHaveCount(0);
  await expect(camera).toHaveAttribute("open");
});

test("an unfinished safe element does not disable the camera Update action", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { camera, elements } = await install(page, 1100);
  await elements.locator('.tile-action[aria-label="Edit"]').click();
  const native = elements.locator("test-native-action-editor");
  await native.evaluate((node) => {
    const editor = node as HTMLElement & { config: Record<string, unknown> };
    editor.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: {
          config: {
            ...editor.config,
            action: undefined,
            target: undefined,
            data: undefined,
          },
        },
        bubbles: true,
        composed: true,
      }),
    );
  });
  await expect(elements.locator(".fields .hint")).toContainText(
    "Other changes can still be saved",
  );
  const update = camera.locator(
    ':scope > form > footer ha-button[variant="brand"][appearance="accent"]',
  );
  await expect(update).not.toHaveJSProperty("disabled", true);
  await update.click();
  await expect(camera).not.toHaveAttribute("open");
  expect(errors).toEqual([]);
});
