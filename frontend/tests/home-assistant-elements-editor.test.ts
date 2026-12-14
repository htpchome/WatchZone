import { afterEach, expect, it, vi } from "vitest";
import { HomeAssistantElementsEditor } from "../src/editor/home-assistant-elements";

class NativeEditor extends HTMLElement {
  config: Record<string, unknown> = {};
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
