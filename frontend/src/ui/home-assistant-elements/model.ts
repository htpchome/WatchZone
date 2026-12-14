import { nativeBadgeAppearance } from "../../styles/theme-tokens";

/** Validated HA picture elements are content inside one camera surface, not Stage nodes. */
export const ELEMENT_TYPES = [
  "state-badge",
  "state-icon",
  "state-label",
  "action-button",
  "icon",
  "image",
  "conditional",
] as const;
/** getRandomValues also works on local HA installations using plain HTTP. */
export function createElementId(): string {
  return crypto.getRandomValues(new Uint32Array(4)).join("-");
}
export type ElementType = (typeof ELEMENT_TYPES)[number];
export interface PictureElement {
  readonly show_name?: boolean;
  readonly badge_size?: "small" | "medium" | "large";
  readonly badge_theme?: boolean;
  readonly id: string;
  readonly type: ElementType;
  readonly style: Readonly<Record<string, string>>;
  readonly elements?: readonly PictureElement[];
  readonly [key: string]: unknown;
}
export interface ElementsSettings {
  readonly visibility: "always" | "controls";
  readonly elements: readonly PictureElement[];
}
const STYLE_KEYS = new Set([
  "left",
  "top",
  "width",
  "height",
  "font-size",
  "color",
  "background-color",
  "opacity",
  "border-radius",
]);
const ELEMENT_KEYS = new Set([
  "id",
  "show_name",
  "badge_size",
  "badge_theme",
  "type",
  "style",
  "elements",
  "entity",
  "icon",
  "name",
  "title",
  "attribute",
  "prefix",
  "suffix",
  "state_color",
  "image",
  "filter",
  "state_filter",
  "aspect_ratio",
  "state_image",
  "tap_action",
  "hold_action",
  "double_tap_action",
  "action",
  "target",
  "data",
  "conditions",
]);
const forbidden = new Set(["__proto__", "prototype", "constructor"]);
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid element configuration.");
  return value as Record<string, unknown>;
}
function safeUrl(value: unknown): void {
  if (typeof value !== "string" || value.length > 4096)
    throw new Error("Invalid element image URL.");
  if (!value) return;
  const url = new URL(value, "https://home-assistant.invalid/");
  if (
    !["https:", "http:", "media-source:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Invalid element image URL.");
}
/** Native HA forms remove optional fields by assigning undefined. Persist data-only copies. */
function elementConfigData(value: unknown, depth = 0): unknown {
  if (depth > 10)
    throw new Error("Element configuration is too deeply nested.");
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  )
    return value;
  if (Array.isArray(value)) {
    if (value.length > 64) throw new Error("Too many element values.");
    return value.map((entry) => elementConfigData(entry, depth + 1));
  }
  return Object.fromEntries(
    Object.entries(object(value))
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => {
        if (forbidden.has(key)) throw new Error("Invalid element property.");
        return [key, elementConfigData(entry, depth + 1)];
      }),
  );
}
export class ElementConfigError extends Error {
  constructor(
    readonly elementId: string,
    readonly field: string,
    readonly position = false,
  ) {
    super("Invalid element field.");
  }
}
/** Sanitize own fields independently of the bounded conditional tree. */
function elementRecord(value: unknown): Record<string, unknown> {
  const input = object(value);
  const result: Record<string, unknown> = {};
  for (const [field, entry] of Object.entries(input)) {
    if (forbidden.has(field))
      throw new ElementConfigError(String(input.id ?? ""), field);
    if (entry === undefined) continue;
    if (field === "elements") {
      result.elements = entry;
      continue;
    }
    try {
      result[field] = elementConfigData(entry);
    } catch {
      throw new ElementConfigError(String(input.id ?? ""), field);
    }
  }
  return result;
}
export function parseElementsSettings(value: unknown): ElementsSettings {
  if (value === undefined) return { visibility: "always", elements: [] };
  const source = object(value);
  if (
    source.visibility !== undefined &&
    !["always", "controls"].includes(String(source.visibility))
  )
    throw new Error("Invalid elements visibility.");
  if (!Array.isArray(source.elements))
    throw new Error("Elements must be a list.");
  const ids = new Set<string>();
  let count = 0;
  function parse(value: unknown, depth: number): PictureElement {
    const item = elementRecord(value);
    let field = "type";
    try {
      if (++count > 64 || depth > 6)
        throw new Error("Too many nested elements.");
      if (!ELEMENT_TYPES.includes(item.type as ElementType))
        throw new Error("Unsupported Home Assistant element.");
      field = "id";
      if (
        typeof item.id !== "string" ||
        !/^[\w-]{1,80}$/.test(item.id) ||
        ids.has(item.id)
      )
        throw new Error("Elements require unique IDs.");
      ids.add(item.id);
      for (const key of Object.keys(item)) {
        field = key;
        if (!ELEMENT_KEYS.has(key))
          throw new Error(`Unsupported element property: ${key}`);
      }
      field = "style";
      const style: Record<string, string> =
        item.type === "conditional" ? {} : { left: "50%", top: "50%" };
      for (const [key, raw] of Object.entries(
        item.style === undefined ? {} : object(item.style),
      )) {
        field = `style.${key}`;
        if (!STYLE_KEYS.has(key) || typeof raw !== "string")
          throw new Error("Unsupported element style.");
        if (["left", "top"].includes(key)) {
          if (!/^\d+(\.\d+)?%$/.test(raw) || Number.parseFloat(raw) > 100)
            throw new Error(
              "Element positions must be percentages from 0 to 100.",
            );
        } else if (
          ["width", "height", "font-size", "border-radius"].includes(key)
        ) {
          if (
            !/^\d+(\.\d+)?(px|rem|em|%)$/.test(raw) ||
            Number.parseFloat(raw) > 1000
          )
            throw new Error("Invalid element size.");
        } else if (key === "opacity") {
          if (!/^(0(\.\d+)?|1(\.0+)?)$/.test(raw))
            throw new Error("Invalid element opacity.");
        } else if (
          !/^(#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d.,% /]+\)|var\(--wzc-[\w-]+\))$/i.test(
            raw,
          )
        )
          throw new Error("Invalid element color.");
        style[key] = raw;
      }
      field = "show_name";
      if (item.show_name !== undefined && typeof item.show_name !== "boolean")
        throw new Error("Invalid badge name visibility.");
      field = "badge_size";
      if (
        item.badge_size !== undefined &&
        !["small", "medium", "large"].includes(String(item.badge_size))
      )
        throw new Error("Invalid badge size.");
      field = "badge_theme";
      if (
        item.badge_theme !== undefined &&
        typeof item.badge_theme !== "boolean"
      )
        throw new Error("Invalid badge theme preference.");
      field = "image";
      if (item.image !== undefined) {
        const image = item.image;
        if (typeof image === "object" && image !== null) {
          const source = object(image);
          if (source.media_content_id !== undefined)
            safeUrl(source.media_content_id);
        } else safeUrl(image);
      }
      field = "state_image";
      if (item.state_image !== undefined)
        for (const url of Object.values(object(item.state_image))) safeUrl(url);
      for (const key of ["tap_action", "hold_action", "double_tap_action"]) {
        field = key;
        if (item[key] === undefined) continue;
        const action = object(item[key]);
        if (
          action.action !== undefined &&
          ![
            "none",
            "more-info",
            "toggle",
            "navigate",
            "url",
            "perform-action",
            "assist",
          ].includes(String(action.action))
        )
          throw new Error("Unsupported element action.");
        if (action.url_path !== undefined) safeUrl(action.url_path);
      }
      field = "entity";
      if (
        item.entity !== undefined &&
        (typeof item.entity !== "string" ||
          (item.entity !== "" && !/^[\w]+\.[\w]+$/.test(item.entity)))
      )
        throw new Error("Invalid element entity.");
      field = "conditions";
      if (
        item.type === "conditional" &&
        (!Array.isArray(item.conditions) ||
          (item.elements !== undefined && !Array.isArray(item.elements)))
      )
        throw new Error(
          "Conditional elements require conditions and child lists.",
        );
      field = "elements";
      if (item.type !== "conditional" && item.elements !== undefined)
        throw new Error("Only conditional elements may contain children.");
      const children =
        item.type === "conditional"
          ? Array.isArray(item.elements)
            ? item.elements.map((child) => parse(child, depth + 1))
            : []
          : undefined;
      return {
        ...item,
        id: item.id,
        type: item.type as ElementType,
        style,
        ...(children ? { elements: children } : {}),
      };
    } catch (error) {
      if (error instanceof ElementConfigError) throw error;
      throw new ElementConfigError(
        String(item.id ?? ""),
        field,
        field === "style.left" || field === "style.top",
      );
    }
  }
  return {
    visibility: source.visibility === "controls" ? "controls" : "always",
    elements: source.elements.map((item) => parse(item, 0)),
  };
}
export function nativeElementConfig(
  element: PictureElement,
  applyBadgeVisibility = true,
): Record<string, unknown> {
  const { elements, ...config } = element;
  const native: Record<string, unknown> = config;
  delete native.id;
  delete native.show_name;
  delete native.badge_size;
  delete native.badge_theme;
  if (applyBadgeVisibility && element.type === "image")
    native.style = { width: "30%", ...element.style };
  if (applyBadgeVisibility && element.type === "state-badge")
    native.style = {
      ...element.style,
      ...nativeBadgeAppearance(
        element.badge_size,
        element.badge_theme === true,
        element.style["font-size"],
      ),
    };
  if (element.type === "conditional") delete native.style;
  // HA renders name:null as hidden, but its native editor only accepts optional strings.
  if (
    !applyBadgeVisibility &&
    element.type === "state-badge" &&
    native.name === null
  )
    delete native.name;
  if (applyBadgeVisibility && element.type === "state-badge") {
    if (element.show_name === false) native.name = null;
    else if (element.show_name === true && native.name === null)
      delete native.name;
  }
  return {
    ...native,
    ...(elements
      ? {
          elements: elements.map((child) =>
            nativeElementConfig(child, applyBadgeVisibility),
          ),
        }
      : {}),
  };
}
export function walkElements(
  elements: readonly PictureElement[],
): readonly PictureElement[] {
  return elements.flatMap((element) => [
    element,
    ...walkElements(element.elements ?? []),
  ]);
}
export function updateElement(
  elements: readonly PictureElement[],
  id: string,
  update: (element: PictureElement) => PictureElement | undefined,
): readonly PictureElement[] {
  return elements.flatMap((element) => {
    if (element.id === id) {
      const next = update(element);
      return next ? [next] : [];
    }
    return [
      element.elements
        ? { ...element, elements: updateElement(element.elements, id, update) }
        : element,
    ];
  });
}
export function elementIsComplete(element: PictureElement): boolean {
  if (["state-badge", "state-icon", "state-label"].includes(element.type))
    return typeof element.entity === "string" && !!element.entity;
  if (element.type === "image")
    return Boolean(
      (typeof element.image === "string"
        ? element.image
        : (element.image as { media_content_id?: unknown } | undefined)
            ?.media_content_id) ||
      (element.state_image && Object.keys(element.state_image).length > 0),
    );
  if (element.type === "action-button")
    return (
      typeof element.action === "string" &&
      /^[\w]+\.[\w]+$/.test(element.action)
    );
  if (element.type === "icon")
    return (
      typeof element.icon === "string" && /^[\w-]+:[\w-]+$/.test(element.icon)
    );
  return (element.elements ?? []).every(elementIsComplete);
}

/** Incomplete drafts stay editable without hiding a conditional's configured siblings. */
export function runtimeElements(
  elements: readonly PictureElement[],
): readonly PictureElement[] {
  return elements.flatMap((element) => {
    if (element.type !== "conditional")
      return elementIsComplete(element) ? [element] : [];
    const children = runtimeElements(element.elements ?? []);
    return children.length ? [{ ...element, elements: children }] : [];
  });
}

/** Native conditional editors omit our IDs; match unchanged children before edited ones. */
export function reconcileNativeConfig(
  config: Record<string, unknown>,
  previous?: PictureElement,
  depth = 0,
): PictureElement {
  if (
    depth > 6 ||
    (Array.isArray(config.elements) && config.elements.length > 64)
  )
    throw new ElementConfigError(previous?.id ?? "", "elements");
  const canonical = (value: unknown): string =>
    JSON.stringify(value, (_key, item: unknown) =>
      item && typeof item === "object" && !Array.isArray(item)
        ? Object.fromEntries(
            Object.entries(item).sort(([left], [right]) =>
              left.localeCompare(right),
            ),
          )
        : item,
    );
  config = elementRecord(config);
  const children = Array.isArray(config.elements)
    ? (config.elements as Record<string, unknown>[])
    : undefined;
  const previousChildren = previous?.elements ?? [];
  const used = new Set<string>();
  const matches = children?.map((child) => {
    const match = previousChildren.find(
      (item) =>
        !used.has(item.id) &&
        canonical(nativeElementConfig(item, false)) === canonical(child),
    );
    if (match) used.add(match.id);
    return match;
  });
  return {
    ...config,
    ...(previous?.show_name !== undefined
      ? { show_name: previous.show_name }
      : previous?.type === "state-badge" && previous.name === null
        ? { show_name: false }
        : {}),
    ...(config.type === "state-badge" && previous?.badge_size !== undefined
      ? { badge_size: previous.badge_size }
      : {}),
    ...(config.type === "state-badge" && previous?.badge_theme !== undefined
      ? { badge_theme: previous.badge_theme }
      : {}),
    id: previous?.id ?? createElementId(),
    type: (config.type === "service-button"
      ? "action-button"
      : config.type) as ElementType,
    style: (config.style as Record<string, string> | undefined) ??
      previous?.style ?? { left: "50%", top: "50%" },
    ...(children
      ? {
          elements: children.map((child, index) => {
            const match =
              matches?.[index] ??
              previousChildren.find((item) => !used.has(item.id));
            if (match) used.add(match.id);
            return reconcileNativeConfig(child, match, depth + 1);
          }),
        }
      : {}),
  };
}

/** Incomplete, data-safe drafts may be saved; runtime only instantiates complete elements. */
export function missingElementField(
  element: PictureElement,
): string | undefined {
  if (elementIsComplete(element)) return undefined;
  if (element.type.startsWith("state-")) return "entity";
  if (element.type === "image") return "image";
  if (element.type === "icon") return "icon";
  if (element.type === "action-button") return "action";
  return undefined;
}
