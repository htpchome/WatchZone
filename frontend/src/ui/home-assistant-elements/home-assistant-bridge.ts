import type { HomeAssistant } from "../../core/home-assistant";

export interface NativeElement extends HTMLElement {
  delegatedActions?: boolean;
  hass?: HomeAssistant;
  setConfig(config: Record<string, unknown>): void;
}
interface NativeConstructor {
  getConfigElement?: () => Promise<NativeElement>;
}
interface CardHelpers {
  createHuiElement?: (config: Record<string, unknown>) => NativeElement;
}
let helpers: Promise<CardHelpers> | undefined;

/** HA's public helper boundary; never reach into native shadow roots or dialog internals. */
async function cardHelpers(): Promise<CardHelpers> {
  const loader = (
    window as Window & { loadCardHelpers?: () => Promise<CardHelpers> }
  ).loadCardHelpers;
  if (!loader)
    throw new Error("Home Assistant element helpers are unavailable.");
  const pending = (helpers ??= loader());
  try {
    return await pending;
  } catch (error) {
    if (helpers === pending) helpers = undefined;
    throw error;
  }
}
export async function createNativeElement(
  config: Record<string, unknown>,
  hass?: HomeAssistant,
): Promise<NativeElement> {
  const factory = (await cardHelpers()).createHuiElement;
  if (!factory)
    throw new Error("Home Assistant element helpers are unavailable.");
  const element = factory(structuredClone(config));
  element.hass = hass;
  return element;
}
export async function createNativeEditor(
  config: Record<string, unknown>,
  hass?: HomeAssistant,
): Promise<NativeElement | undefined> {
  await cardHelpers();
  const type =
    config.type === "action-button" ? "service-button" : String(config.type);
  const constructor = customElements.get(`hui-${type}-element`) as
    (CustomElementConstructor & NativeConstructor) | undefined;
  if (!constructor) throw new Error("Home Assistant element is unavailable.");
  const editor = await constructor.getConfigElement?.();
  if (editor) setNativeConfig(editor, config, hass);
  return editor;
}

/** Conditional's public light-DOM children otherwise delegate gestures to HA's picture card. */
export function enableNativeActions(element: NativeElement): () => void {
  const enable = () => {
    for (const node of [
      element,
      ...element.querySelectorAll<NativeElement>("*"),
    ]) {
      if ("delegatedActions" in node) node.delegatedActions = false;
    }
  };
  enable();
  if (element.localName !== "hui-conditional-element") return () => undefined;
  const observer = new MutationObserver(enable);
  observer.observe(element, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Geometry stays on our gesture wrapper; native hosts own their appearance. */
export function applyElementAppearance(
  element: NativeElement,
  style: Readonly<Record<string, string>>,
): void {
  for (const key of [
    "font-size",
    "color",
    "background-color",
    "opacity",
    "border-radius",
  ]) {
    if (style[key] !== undefined) element.style.setProperty(key, style[key]);
    else element.style.removeProperty(key);
  }
}

/** HA owns its mutable copy; native editors must not mutate the pending camera draft. */
export function setNativeConfig(
  element: NativeElement,
  config: Record<string, unknown>,
  hass?: HomeAssistant,
): void {
  element.hass = hass;
  element.setConfig(structuredClone(config));
}
