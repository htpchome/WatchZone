const PICKER_ANCESTOR_TAGS = new Set([
  "HUI-CARD-PICKER",
  "HUI-DIALOG-CREATE-CARD",
  "HUI-CARD-OPTIONS",
]);

/** Loads the fixed zero-network picker presentation on first use. */
export function loadCardPickerPreview(): Promise<void> {
  return import("./preview").then(() => undefined);
}

/** Home Assistant does not expose a formal picker-preview flag to custom cards. */
export function isHomeAssistantCardPickerPreview(host: HTMLElement): boolean {
  let node: Node | null = host;
  for (let depth = 0; node && depth < 16; depth += 1) {
    if (node instanceof HTMLElement && PICKER_ANCESTOR_TAGS.has(node.tagName)) {
      return true;
    }
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : node.parentNode;
  }
  return false;
}

export async function createCardPickerStubConfig(hass: unknown) {
  const { createCardPickerStubConfig: createStub } =
    await import("./stub-config");
  return createStub(hass);
}
