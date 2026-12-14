import type { HomeAssistant } from "../../core/home-assistant";
import { nativeBadgeAppearance } from "../../styles/theme-tokens";
import { nativeElementConfig, type PictureElement } from "./model";
import type { LocalizeFunction, TranslationKey } from "../../core/localization";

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
  item?: PictureElement,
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
  if (item?.type === "state-badge") {
    const defaults = nativeBadgeAppearance();
    const appearance = nativeBadgeAppearance(
      item.badge_size as "small" | "medium" | "large" | undefined,
      item.badge_theme === true,
      style["font-size"],
    );
    for (const key of Object.keys(defaults)) {
      if (appearance[key] !== undefined)
        element.style.setProperty(key, appearance[key]);
      else element.style.removeProperty(key);
    }
    // Theme mode inherits the host's text color unless a user supplied one.
    if (item.badge_theme === true && style.color)
      element.style.setProperty("color", style.color);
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

/** HA's public image form, restricted to still images supported by this surface. */
export const imageEditorSchema = [
  { name: "entity", selector: { entity: {} } },
  { name: "title", selector: { text: {} } },
  {
    name: "interactions",
    type: "expandable",
    flatten: true,
    schema: ["tap_action", "hold_action", "double_tap_action"].map((name) => ({
      name,
      selector: {
        ui_action: {
          default_action: name === "double_tap_action" ? "none" : "more-info",
        },
      },
      context: { entity_id: "entity", area_id: "area" },
    })),
  },
  {
    name: "image",
    selector: {
      media: {
        accept: ["image/*"],
        image_upload: true,
        hide_content_type: true,
      },
    },
  },
  { name: "state_image", selector: { object: {} } },
  { name: "filter", selector: { text: {} } },
  { name: "state_filter", selector: { object: {} } },
  { name: "aspect_ratio", selector: { text: {} } },
  { name: "style", selector: { object: {} } },
];

export function imageEditorData(item: PictureElement): Record<string, unknown> {
  const config = structuredClone(nativeElementConfig(item, false));
  if (typeof config.image === "string")
    config.image = { media_content_id: config.image };
  return config;
}

export function imageEditorLabel(
  localize: LocalizeFunction,
  schema: { name: string },
): string {
  return localize(
    schema.name === "interactions"
      ? "editor.interactions"
      : (`elements.field.${schema.name}` as TranslationKey),
  );
}
