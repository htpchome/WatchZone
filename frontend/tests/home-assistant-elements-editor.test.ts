import { afterEach, expect, it, vi } from "vitest";
import { HomeAssistantElementsEditor } from "../src/editor/home-assistant-elements";

class NativeEditor extends HTMLElement {
  config: Record<string, unknown> = {};
  targetPickerOpen = false;
  change(config: Record<string, unknown>): void {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }
  setConfig(config: Record<string, unknown>) {
    this.config = config;
    if (config.tap_action)
      (config.tap_action as Record<string, unknown>).action = "toggle";
  }
}
let deliverEditor: (() => void) | undefined;
let editorLoads = 0;
class NativeElement extends HTMLElement {
  setConfig() {}
  static getConfigElement() {
    editorLoads++;
    return new Promise<NativeEditor>((resolve) => {
      deliverEditor = () =>
        resolve(
          document.createElement("test-delayed-native-editor") as NativeEditor,
        );
    });
  }
}
customElements.define("test-delayed-native-editor", NativeEditor);
customElements.define("test-delayed-native-element", NativeElement);
customElements.define(
  "hui-state-badge-element",
  class extends NativeElement {},
);
afterEach(() => document.body.replaceChildren());
it("a late native editor uses the current lens draft and can reconnect without stale controls", async () => {
  Object.assign(window, {
    loadCardHelpers: async () => ({
      createHuiElement: () =>
        document.createElement("test-delayed-native-element"),
    }),
  });
  const editor = new HomeAssistantElementsEditor();
  const settings = (entity: string) => ({
    elements: [
      {
        id: "badge",
        type: "state-badge",
        entity,
        name: entity,
        tap_action: { action: "more-info" },
        style: { left: "50%", top: "50%" },
      },
    ],
  });
  editor.value = settings("sensor.first_lens");
  document.body.append(editor);
  await editor.updateComplete;
  editor
    .shadowRoot!.querySelector<HTMLButtonElement>(
      '.tile-action[aria-label="Edit"]',
    )!
    .click();
  await vi.waitFor(() => expect(deliverEditor).toBeTypeOf("function"));
  editor.value = settings("sensor.second_lens");
  await editor.updateComplete;
  deliverEditor!();
  await vi.waitFor(() =>
    expect(
      editor.shadowRoot?.querySelector("test-delayed-native-editor"),
    ).toBeInstanceOf(HTMLElement),
  );
  const native = editor.shadowRoot!.querySelector(
    "test-delayed-native-editor",
  ) as NativeEditor;
  expect(native.config.entity).toBe("sensor.second_lens");
  expect(native.config.name).toBe("sensor.second_lens");
  expect(
    (editor.value as { elements: { tap_action: { action: string } }[] })
      .elements[0]?.tap_action.action,
  ).toBe("more-info");
  editor.remove();
  await editor.updateComplete;
  expect(editorLoads).toBe(1);
  deliverEditor = undefined;
  document.body.append(editor);
  await vi.waitFor(() => expect(deliverEditor).toBeTypeOf("function"));
  deliverEditor!();
  await vi.waitFor(() =>
    expect(
      editor.shadowRoot?.querySelector("test-delayed-native-editor"),
    ).toBeInstanceOf(HTMLElement),
  );
  expect(
    (
      editor.shadowRoot!.querySelector(
        "test-delayed-native-editor",
      ) as NativeEditor
    ).config.entity,
  ).toBe("sensor.second_lens");
});

class FormNativeEditor extends HTMLElement {
  config: Record<string, unknown> = {};
  targetPickerOpen = false;
  private _acceptedType?: unknown;
  setConfig(config: Record<string, unknown>) {
    // HA's real editors assert a per-type superstruct schema.
    if (this._acceptedType !== undefined && config.type !== this._acceptedType)
      throw new Error("Native editor received the wrong element type");
    this._acceptedType = config.type;
    this.config = config;
    // Match HA's controlled editor: only parent setConfig updates its retained config.
    // Re-rendering the same editor does not itself close its owned target picker.
  }
  change(config: Record<string, unknown>): void {
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config },
        bubbles: true,
        composed: true,
      }),
    );
  }
}
class FormNativeElement extends HTMLElement {
  static async getConfigElement() {
    return document.createElement("test-form-native-editor");
  }
  setConfig() {}
}
customElements.define("test-form-native-editor", FormNativeEditor);
for (const type of ["state-label", "service-button", "state-icon", "image"])
  customElements.define(
    `hui-${type}-element`,
    class extends FormNativeElement {},
  );

async function editingForm(type: string, fields: Record<string, unknown> = {}) {
  Object.assign(window, {
    loadCardHelpers: async () => ({
      createHuiElement: () =>
        document.createElement("test-delayed-native-element"),
    }),
  });
  const editor = new HomeAssistantElementsEditor();
  editor.value = {
    elements: [
      {
        id: "edited",
        type,
        entity: "sensor.temperature",
        ...(type === "action-button" ? { action: "light.turn_on" } : {}),
        style: { left: "50%", top: "50%" },
        ...fields,
      },
    ],
  };
  // Mirror the actual parent: edits become its camera draft and echo on value.
  const changes: { value: unknown; valid: boolean }[] = [];
  editor.addEventListener("wzc-elements-change", (event) => {
    const detail = (event as CustomEvent<{ value: unknown; valid: boolean }>)
      .detail;
    changes.push(detail);
    editor.value = detail.value;
  });
  deliverEditor = undefined;
  document.body.append(editor);
  await editor.updateComplete;
  editor
    .shadowRoot!.querySelector<HTMLElement>('.tile-action[aria-label="Edit"]')!
    .click();
  const tag =
    type === "image"
      ? "ha-form"
      : type === "state-badge"
        ? "test-delayed-native-editor"
        : "test-form-native-editor";
  if (type === "state-badge") {
    await vi.waitFor(() => expect(deliverEditor).toBeTypeOf("function"));
    deliverEditor!();
  }
  await vi.waitFor(() =>
    expect(editor.shadowRoot!.querySelector(tag)).toBeInstanceOf(HTMLElement),
  );
  const native = editor.shadowRoot!.querySelector(tag) as FormNativeEditor;
  return { editor, native, changes };
}

for (const field of ["prefix", "suffix", "title", "name"] as const) {
  it(`allows deleting the final ${field} character and feeds the cleared config back without replacing the native form`, async () => {
    const { editor, native, changes } = await editingForm(
      field === "name"
        ? "state-badge"
        : field === "title"
          ? "action-button"
          : "state-label",
      {
        [field]: "x",
      },
    );
    const writes = vi.spyOn(native, "setConfig");
    native.targetPickerOpen = true;
    native.change({ ...native.config, [field]: undefined });
    await editor.updateComplete;
    await Promise.resolve();
    const item = (editor.value as { elements: Record<string, unknown>[] })
      .elements[0]!;
    expect(item).not.toHaveProperty(field);
    expect(changes.at(-1)?.valid).toBe(true);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(native.config).not.toHaveProperty(field);
    expect(native.targetPickerOpen).toBe(true);
    expect(native.isConnected).toBe(true);
    expect(native.getRootNode()).toBe(editor.shadowRoot);
    expect(editor.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
  });
}

it("retains an action form's Add target state through native partial target updates", async () => {
  const { editor, native, changes } = await editingForm("action-button", {
    title: "Porch lights",
  });
  const writes = vi.spyOn(native, "setConfig");
  native.targetPickerOpen = true;
  native.change({
    ...native.config,
    target: { entity_id: undefined, device_id: undefined },
    data: undefined,
  });
  await editor.updateComplete;
  expect(writes).toHaveBeenCalledTimes(1);
  expect(native.config.target).toEqual({});
  expect(native.targetPickerOpen).toBe(true);
  expect(changes.at(-1)?.valid).toBe(true);
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).toMatchObject({ target: {} });
  native.change({ ...native.config, target: { entity_id: ["light.porch"] } });
  await editor.updateComplete;
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).toMatchObject({ target: { entity_id: ["light.porch"] } });
  expect(writes).toHaveBeenCalledTimes(2);
  expect(native.config.target).toEqual({ entity_id: ["light.porch"] });
});

it("synchronizes a real external lens/config update after native edits without replacing its editor", async () => {
  const { editor, native } = await editingForm("state-label", { prefix: "x" });
  native.change({ ...native.config, prefix: undefined });
  await editor.updateComplete;
  const writes = vi.spyOn(native, "setConfig");
  editor.value = {
    elements: [
      {
        id: "edited",
        type: "state-label",
        entity: "sensor.second_lens",
        suffix: " °F",
        style: { left: "20%", top: "30%" },
      },
    ],
  };
  await editor.updateComplete;
  expect(writes).toHaveBeenCalledTimes(1);
  expect(native.config).toMatchObject({
    entity: "sensor.second_lens",
    suffix: " °F",
  });
  expect(native.config).not.toHaveProperty("prefix");
  expect(editor.shadowRoot!.querySelector("test-form-native-editor")).toBe(
    native,
  );
});

it("keeps a data-safe incomplete element editable without blocking other camera changes", async () => {
  const { editor, native, changes } = await editingForm("state-label");
  native.change({ ...native.config, entity: undefined });
  await editor.updateComplete;
  expect(changes.at(-1)?.valid).toBe(true);
  expect(
    editor.shadowRoot!.querySelector('[role="status"]')?.textContent,
  ).toContain("Set Entity");
  expect(editor.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
});

it("identifies the edited element and invalid placement field instead of a generic configuration error", async () => {
  const { editor, native, changes } = await editingForm("state-label");
  native.change({ ...native.config, style: { left: "150%", top: "50%" } });
  await editor.updateComplete;
  const message =
    editor.shadowRoot!.querySelector('[role="alert"]')?.textContent;
  expect(message).toContain("State label");
  expect(message).toContain("style.left");
  expect(message).toContain("0% and 100%");
  expect(changes.at(-1)?.valid).toBe(false);
});

it("does not restore a cleared action title on subsequent geometry, target or action changes", async () => {
  const { editor, native } = await editingForm("action-button", { title: "x" });
  native.change({ ...native.config, title: undefined });
  await editor.updateComplete;
  expect(native.config).not.toHaveProperty("title");
  const external = structuredClone(editor.value) as {
    elements: { style: { left: string; top: string } }[];
  };
  external.elements[0]!.style.left = "35%";
  editor.value = external;
  await editor.updateComplete;
  expect(native.config).not.toHaveProperty("title");
  expect(native.config.style).toMatchObject({ left: "35%" });
  // HA's service editor builds the next payload from its last setConfig value.
  native.change({ ...native.config, target: { entity_id: ["light.porch"] } });
  await editor.updateComplete;
  expect(native.config).not.toHaveProperty("title");
  native.change({ ...native.config, action: "light.turn_off" });
  await editor.updateComplete;
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).toMatchObject({
    action: "light.turn_off",
    target: { entity_id: ["light.porch"] },
  });
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).not.toHaveProperty("title");
});

it("does not restore a cleared label prefix when another label field changes", async () => {
  const { editor, native } = await editingForm("state-label", {
    prefix: "x",
    suffix: " degrees",
  });
  native.change({ ...native.config, prefix: undefined });
  await editor.updateComplete;
  native.change({ ...native.config, suffix: " °F" });
  await editor.updateComplete;
  expect(native.config).not.toHaveProperty("prefix");
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).toMatchObject({ suffix: " °F" });
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).not.toHaveProperty("prefix");
});

it("does not re-submit an equivalent external value echo to the controlled native form", async () => {
  const { editor, native } = await editingForm("action-button", {
    title: "Porch",
  });
  native.change({ ...native.config, target: { entity_id: ["light.porch"] } });
  await editor.updateComplete;
  const writes = vi.spyOn(native, "setConfig");
  native.targetPickerOpen = true;
  editor.value = structuredClone(editor.value);
  await editor.updateComplete;
  expect(writes).not.toHaveBeenCalled();
  expect(native.targetPickerOpen).toBe(true);
});

it("loads the new native editor before synchronizing a changed element type", async () => {
  const { editor, native } = await editingForm("state-label", { prefix: "x" });
  const oldWrites = vi.spyOn(native, "setConfig");
  editor.value = {
    elements: [
      {
        id: "edited",
        type: "action-button",
        action: "light.turn_on",
        title: "Porch",
        style: { left: "40%", top: "50%" },
      },
    ],
  };
  await editor.updateComplete;
  await vi.waitFor(() => {
    const replacement = editor.shadowRoot!.querySelector(
      "test-form-native-editor",
    ) as FormNativeEditor | null;
    expect(replacement).not.toBeNull();
    expect(replacement).not.toBe(native);
    expect(replacement!.config.type).toBe("action-button");
  });
  expect(oldWrites).not.toHaveBeenCalled();
  expect(native.isConnected).toBe(false);
});

it("round-trips badge size and explicit theme false without replacing its native editor", async () => {
  const { editor, native, changes } = await editingForm("state-badge");
  const selector = editor.shadowRoot!.querySelector(
    "wzc-segmented-control",
  ) as HTMLElement & { value: string };
  expect(selector.value).toBe("medium");
  const theme = () =>
    editor.shadowRoot!.querySelector<HTMLElement & { checked: boolean }>(
      'ha-switch[aria-label="Follow theme colors"]',
    )!;
  expect(theme().checked).toBe(false);
  for (const value of ["small", "large", "medium"]) {
    selector.dispatchEvent(
      new CustomEvent("wzc-segmented-control-value", {
        detail: { value },
        bubbles: true,
        composed: true,
      }),
    );
    await editor.updateComplete;
    expect(
      (editor.value as { elements: Record<string, unknown>[] }).elements[0]
        ?.badge_size,
    ).toBe(value);
  }
  for (const checked of [true, false]) {
    theme().checked = checked;
    theme().dispatchEvent(new Event("change", { bubbles: true }));
    await editor.updateComplete;
    expect(
      (editor.value as { elements: Record<string, unknown>[] }).elements[0]
        ?.badge_theme,
    ).toBe(checked);
  }
  native.change({ ...native.config, name: "Kitchen" });
  await editor.updateComplete;
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0],
  ).toMatchObject({
    badge_theme: false,
    badge_size: "medium",
    name: "Kitchen",
  });
  expect(editor.shadowRoot!.querySelector("test-delayed-native-editor")).toBe(
    native,
  );
  expect(changes.every((change) => change.valid)).toBe(true);
});

it("commits image width and resize dimensions in the same camera draft", async () => {
  const { editor, changes } = await editingForm("image", {
    image: "/local/test.png",
  });
  const width = editor.shadowRoot!.querySelector<HTMLInputElement>(
    'input[aria-label="Image width"]',
  )!;
  expect(width.value).toBe("30%");
  width.value = "25%";
  width.dispatchEvent(new Event("change", { bubbles: true }));
  await editor.updateComplete;
  const canvas = editor.shadowRoot!.querySelector("wzc-camera-elements")!;
  canvas.dispatchEvent(
    new CustomEvent("wzc-elements-position", {
      detail: { id: "edited", left: 60, top: 55, width: 40, height: 35 },
      bubbles: true,
      composed: true,
    }),
  );
  await editor.updateComplete;
  expect(
    (editor.value as { elements: Record<string, unknown>[] }).elements[0]
      ?.style,
  ).toEqual({ left: "60%", top: "55%", width: "40%", height: "35%" });
  expect(changes.every((change) => change.valid)).toBe(true);
});

it("edits still images with HA's public form without camera options or shared mutable drafts", async () => {
  const { editor, changes } = await editingForm("image", {
    image: "/local/front.jpg",
    title: "x",
    aspect_ratio: "16:9",
  });
  const form = editor.shadowRoot!.querySelector("ha-form") as HTMLElement & {
    schema: unknown;
    data: Record<string, unknown>;
    computeLabel: unknown;
  };
  const schema = form.schema;
  const label = form.computeLabel;
  expect(JSON.stringify(schema)).not.toMatch(/camera_image|camera_view/);
  expect(JSON.stringify(schema)).toContain('"image_upload":true');
  expect(JSON.stringify(schema)).toContain('"ui_action"');
  (form.data.style as Record<string, string>).left = "25%";
  expect(
    (editor.value as { elements: { style: { left: string } }[] }).elements[0]
      ?.style.left,
  ).toBe("50%");
  form.dispatchEvent(
    new CustomEvent("value-changed", {
      detail: {
        value: {
          ...form.data,
          title: undefined,
          image: { media_content_id: "/local/updated.jpg" },
          tap_action: {
            action: "perform-action",
            perform_action: "light.turn_on",
            target: { entity_id: ["light.porch"] },
          },
        },
      },
      bubbles: true,
      composed: true,
    }),
  );
  await editor.updateComplete;
  const item = (editor.value as { elements: Record<string, unknown>[] })
    .elements[0]!;
  expect(item).not.toHaveProperty("title");
  expect(item.image).toEqual({ media_content_id: "/local/updated.jpg" });
  expect(item.aspect_ratio).toBe("16:9");
  expect(item.tap_action).toMatchObject({
    target: { entity_id: ["light.porch"] },
  });
  expect(form.schema).toBe(schema);
  expect(form.computeLabel).toBe(label);
  expect(editor.shadowRoot!.querySelector("ha-form")).toBe(form);
  expect(changes.every((change) => change.valid)).toBe(true);
});
