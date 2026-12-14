import { afterEach, describe, expect, it, vi } from "vitest";
import {
  normalizeCardConfig,
  createDefaultCameraConfig,
} from "../src/core/config";
import { toYamlCardConfig } from "../src/core/yaml-config";
import { canCommitCameraDraft } from "../src/editor/camera-draft-policy";
import { elementEntityIds } from "../src/ui/home-assistant-elements";
import {
  parseElementsSettings,
  reconcileNativeConfig,
  nativeElementConfig,
  updateElement,
  elementIsComplete,
  missingElementField,
  ElementConfigError,
  runtimeElements,
} from "../src/ui/home-assistant-elements/model";
import {
  CAMERA_ELEMENTS_TAG,
  CAMERA_ELEMENTS_POSITION_EVENT,
} from "../src/core/constants";
import "../src/ui/home-assistant-elements/elements";
import type { CameraElements } from "../src/ui/home-assistant-elements/elements";
const icon = {
  id: "porch",
  type: "state-icon",
  entity: "light.porch",
  style: { left: "25%", top: "75%" },
};

describe("Home Assistant camera elements", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });
  it("preserves per-camera content through normalization, YAML and camera draft comparison", () => {
    const settings = { visibility: "controls", elements: [icon] };
    const baseline = createDefaultCameraConfig("camera.front");
    const config = normalizeCardConfig({
      cameras: [{ ...baseline, home_assistant_elements: settings }],
    });
    expect(normalizeCardConfig(toYamlCardConfig(config))).toEqual(config);
    expect(
      canCommitCameraDraft({
        baseline,
        draft: config.cameras[0],
        cameras: [baseline],
        editingCameraIndex: 0,
        cameraName: (value) => value,
      }),
    ).toBe(true);
    expect(
      toYamlCardConfig(normalizeCardConfig({ cameras: [baseline] })).cameras,
    ).toEqual([{ entity_id: "camera.front" }]);
  });
  it("normalizes placement and strips internal identities from native conditional children", () => {
    const settings = parseElementsSettings({
      elements: [
        {
          id: "condition",
          type: "conditional",
          conditions: [{ entity: "binary_sensor.motion", state: "on" }],
          elements: [icon],
        },
      ],
    });
    expect(nativeElementConfig(settings.elements[0]!)).toEqual({
      type: "conditional",
      conditions: [{ entity: "binary_sensor.motion", state: "on" }],
      elements: [
        { type: "state-icon", entity: "light.porch", style: icon.style },
      ],
    });
    expect(elementEntityIds(settings).sort()).toEqual([
      "binary_sensor.motion",
      "light.porch",
    ]);
    const changed = updateElement(settings.elements, "porch", (item) => ({
      ...item,
      name: null,
    }));
    expect(changed[0]?.elements?.[0]?.name).toBeNull();
    expect(settings.elements[0]?.elements?.[0]?.name).toBeUndefined();
  });
  it.each([
    { ...icon, type: "custom:untrusted" },
    { ...icon, style: { left: "101%" } },
    { ...icon, style: { transform: "scale(5)" } },
    { ...icon, style: { color: "url(javascript:alert(1))" } },
    { ...icon, camera_image: "camera.front" },
    { ...icon, elements: [{ type: "custom:untrusted" }] },
    { ...icon, tap_action: { action: "url", url_path: "javascript:alert(1)" } },
    {
      id: "image",
      type: "image",
      image: "https://user:password@example.com/image.jpg",
    },
  ])("rejects unsupported active content before calling HA: %j", (item) => {
    expect(() => parseElementsSettings({ elements: [item] })).toThrow();
  });
  it("keeps conditional child identities and positions when HA reorders its native list", () => {
    const previous = parseElementsSettings({
      elements: [
        {
          id: "group",
          type: "conditional",
          conditions: [],
          elements: [
            icon,
            {
              ...icon,
              id: "back",
              entity: "light.back",
              style: { left: "80%", top: "10%" },
            },
          ],
        },
      ],
    }).elements[0]!;
    const config = nativeElementConfig(previous);
    config.elements = [...(config.elements as unknown[])].reverse();
    const next = reconcileNativeConfig(config, previous);
    expect(next.elements?.map((item) => item.id)).toEqual(["back", "porch"]);
    expect(next.elements?.[0]?.style).toEqual({ left: "80%", top: "10%" });
  });
  it("retains unique identities when a conditional contains identical elements", () => {
    const previous = parseElementsSettings({
      elements: [
        {
          id: "group",
          type: "conditional",
          conditions: [],
          elements: [icon, { ...icon, id: "copy" }],
        },
      ],
    }).elements[0]!;
    const next = reconcileNativeConfig(
      nativeElementConfig(previous, false),
      previous,
    );
    expect(next.elements?.map((item) => item.id)).toEqual(["porch", "copy"]);
    expect(() => parseElementsSettings({ elements: [next] })).not.toThrow();
  });
  it("hides a badge name through HA while preserving its custom label for restoring", () => {
    const badge = parseElementsSettings({
      elements: [
        { ...icon, type: "state-badge", name: "Porch", show_name: false },
      ],
    }).elements[0]!;
    expect(nativeElementConfig(badge).name).toBeNull();
    expect(nativeElementConfig(badge)).not.toHaveProperty("show_name");
    expect(nativeElementConfig({ ...badge, show_name: true }).name).toBe(
      "Porch",
    );
    expect(nativeElementConfig(badge, false).name).toBe("Porch");
  });
  it("retains badge size and theme preferences outside HA's native configuration", () => {
    const badge = parseElementsSettings({
      elements: [
        {
          ...icon,
          type: "state-badge",
          badge_size: "small",
          badge_theme: false,
        },
      ],
    }).elements[0]!;
    const native = nativeElementConfig(badge, false);
    expect(native).not.toHaveProperty("badge_size");
    expect(native).not.toHaveProperty("badge_theme");
    const changed = parseElementsSettings({
      elements: [
        reconcileNativeConfig({ ...native, title: "Temperature" }, badge),
      ],
    }).elements[0]!;
    expect(changed.badge_size).toBe("small");
    expect(changed.badge_theme).toBe(false);
    expect(changed.title).toBe("Temperature");
    expect(badge).not.toHaveProperty("title");
    const renamedType = reconcileNativeConfig(
      { type: "state-icon", entity: "light.porch" },
      badge,
    );
    expect(renamedType).not.toHaveProperty("badge_size");
    expect(renamedType).not.toHaveProperty("badge_theme");
  });
  it.each([{ badge_size: "huge" }, { badge_theme: "true" }])(
    "rejects invalid badge presentation settings: %j",
    (settings) => {
      expect(() =>
        parseElementsSettings({
          elements: [{ ...icon, type: "state-badge", ...settings }],
        }),
      ).toThrow(ElementConfigError);
    },
  );
  it("supports em-based native appearance styles", () => {
    const badge = parseElementsSettings({
      elements: [
        {
          ...icon,
          type: "state-badge",
          style: { ...icon.style, "font-size": "1.5em", width: "2.5em" },
        },
      ],
    }).elements[0]!;
    expect(nativeElementConfig(badge, false).style).toEqual({
      ...icon.style,
      "font-size": "1.5em",
      width: "2.5em",
    });
  });
  it("applies runtime defaults to nested image and badge children without changing editor configuration", () => {
    const conditional = parseElementsSettings({
      elements: [
        {
          id: "group",
          type: "conditional",
          conditions: [],
          elements: [
            {
              id: "image",
              type: "image",
              image: "/local/front.jpg",
              style: { left: "10%", top: "20%" },
            },
            {
              ...icon,
              type: "state-badge",
              badge_size: "small",
              badge_theme: false,
            },
          ],
        },
      ],
    }).elements[0]!;
    const runtime = nativeElementConfig(conditional).elements as Record<
      string,
      unknown
    >[];
    expect(runtime[0]?.style).toMatchObject({
      width: "30%",
      left: "10%",
      top: "20%",
    });
    expect(runtime[1]?.style).toMatchObject({
      "font-size": "calc(1em * 0.5)",
      color: "var(--wzc-media-overlay-color)",
    });
    const editor = nativeElementConfig(conditional, false).elements as Record<
      string,
      unknown
    >[];
    expect(editor[0]?.style).not.toHaveProperty("width");
    expect(editor[1]?.style).toEqual(icon.style);
    expect(editor[1]).not.toHaveProperty("badge_size");
    expect(editor[1]).not.toHaveProperty("badge_theme");
    expect(conditional.elements?.[0]?.style).not.toHaveProperty("width");
  });
  it.each([
    { camera_image: "light.porch" },
    { camera_image: 3 },
    { camera_image: "camera.front", camera_view: "invalid" },
    { camera_image: "camera.front", camera_view: true },
  ])("rejects invalid camera image settings: %j", (settings) => {
    expect(() =>
      parseElementsSettings({
        elements: [{ id: "camera-image", type: "image", ...settings }],
      }),
    ).toThrow(ElementConfigError);
  });
  it("opens an unnamed badge in HA's editor without null and retains its runtime name suppression", () => {
    const badge = parseElementsSettings({
      elements: [{ ...icon, type: "state-badge", name: null }],
    }).elements[0]!;
    expect(nativeElementConfig(badge).name).toBeNull();
    const editorConfig = nativeElementConfig(badge, false);
    expect(editorConfig).not.toHaveProperty("name");
    const edited = parseElementsSettings({
      elements: [
        reconcileNativeConfig(
          { ...editorConfig, title: "Updated title" },
          badge,
        ),
      ],
    }).elements[0]!;
    expect(edited.title).toBe("Updated title");
    expect(edited.show_name).toBe(false);
    expect(nativeElementConfig(edited).name).toBeNull();
    expect(nativeElementConfig(edited, false)).not.toHaveProperty("name");
    const named = reconcileNativeConfig(
      { ...editorConfig, name: "Porch" },
      badge,
    );
    expect(nativeElementConfig(named).name).toBeNull();
    expect(nativeElementConfig({ ...named, show_name: true }).name).toBe(
      "Porch",
    );
  });
  it("tracks entity state for the full supported conditional nesting depth", () => {
    let element: Record<string, unknown> = icon;
    for (let depth = 0; depth < 6; depth++)
      element = {
        id: `group-${depth}`,
        type: "conditional",
        conditions: [],
        elements: [element],
      };
    const settings = parseElementsSettings({ elements: [element] });
    expect(elementEntityIds(settings)).toEqual(["light.porch"]);
  });
  it("bounds duplicate identities, nested content and element counts", () => {
    expect(() => parseElementsSettings({ elements: [icon, icon] })).toThrow();
    expect(() =>
      parseElementsSettings({
        elements: Array.from({ length: 65 }, (_, i) => ({
          ...icon,
          id: `icon-${i}`,
        })),
      }),
    ).toThrow();
    expect(
      elementIsComplete(
        parseElementsSettings({ elements: [{ ...icon, entity: "" }] })
          .elements[0]!,
      ),
    ).toBe(false);
  });
  it.each(["name", "title", "prefix", "suffix"])(
    "clears the final character of optional %s without resurrecting it",
    (field) => {
      const previous = parseElementsSettings({
        elements: [{ ...icon, type: "state-label", [field]: "x" }],
      }).elements[0]!;
      const native = {
        ...nativeElementConfig(previous, false),
        [field]: undefined,
      };
      const next = reconcileNativeConfig(native, previous);
      const saved = parseElementsSettings({ elements: [next] }).elements[0]!;
      expect(saved).not.toHaveProperty(field);
      expect(nativeElementConfig(saved, false)).not.toHaveProperty(field);
      expect(previous[field]).toBe("x");
    },
  );
  it("lets HA remove optional style keys without losing positions when style is omitted", () => {
    const previous = parseElementsSettings({
      elements: [
        { ...icon, style: { ...icon.style, width: "80px", color: "blue" } },
      ],
    }).elements[0]!;
    const native = nativeElementConfig(previous, false);
    const edited = reconcileNativeConfig(
      { ...native, style: { left: "25%", top: "75%", width: undefined } },
      previous,
    );
    expect(edited.style).toEqual({ left: "25%", top: "75%" });
    const withoutStyle = { ...native };
    delete withoutStyle.style;
    expect(reconcileNativeConfig(withoutStyle, previous).style).toEqual(
      previous.style,
    );
    const cleared = parseElementsSettings({
      elements: [reconcileNativeConfig({ ...native, style: {} }, previous)],
    }).elements[0]!;
    expect(cleared.style).toEqual({ left: "50%", top: "50%" });
  });
  it("accepts partial and populated HA action targets without mutating the native form draft", () => {
    const form = {
      id: "button",
      type: "action-button",
      action: "homeassistant.turn_on",
      title: undefined,
      data: undefined,
      target: { entity_id: undefined, area_id: ["porch"] },
    };
    const parsed = parseElementsSettings({ elements: [form] }).elements[0]!;
    expect(parsed).not.toHaveProperty("title");
    expect(parsed).not.toHaveProperty("data");
    expect(parsed.target).toEqual({ area_id: ["porch"] });
    expect(form.target).toHaveProperty("entity_id", undefined);
    const populated = reconcileNativeConfig(
      {
        ...nativeElementConfig(parsed),
        target: { entity_id: ["light.porch"], area_id: undefined },
      },
      parsed,
    );
    expect(
      parseElementsSettings({ elements: [populated] }).elements[0]?.target,
    ).toEqual({ entity_id: ["light.porch"] });
    expect(elementIsComplete(populated)).toBe(true);
  });
  it("canonicalizes the registered service-button type into the supported action-button config", () => {
    const reconciled = reconcileNativeConfig({
      type: "service-button",
      action: "light.turn_on",
      target: {},
    });
    expect(reconciled.type).toBe("action-button");
    expect(() =>
      parseElementsSettings({ elements: [reconciled] }),
    ).not.toThrow();
  });
  it("supports native media-selector image values and preserves only configured image sources", () => {
    const image = parseElementsSettings({
      elements: [
        {
          id: "image",
          type: "image",
          image: {
            media_content_id: "media-source://image_upload/porch",
            media_content_type: "image/jpeg",
            metadata: { title: "Porch", thumbnail: undefined },
          },
          filter: "grayscale(1)",
          state_filter: { on: "brightness(1)" },
          aspect_ratio: "16:9",
        },
      ],
    }).elements[0]!;
    expect(elementIsComplete(image)).toBe(true);
    expect(image.image).toEqual({
      media_content_id: "media-source://image_upload/porch",
      media_content_type: "image/jpeg",
      metadata: { title: "Porch" },
    });
    expect(nativeElementConfig(image).image).toEqual(image.image);
    for (const draft of [
      { image: {} },
      { state_image: {} },
      { image: undefined },
    ]) {
      const incomplete = parseElementsSettings({
        elements: [{ id: "draft", type: "image", ...draft }],
      }).elements[0]!;
      expect(elementIsComplete(incomplete)).toBe(false);
      expect(missingElementField(incomplete)).toBe("image");
    }
  });
  it.each([
    "javascript:alert(1)",
    "https://user:password@example.com/image.jpg",
  ])(
    "rejects an unsafe media-selector source and identifies its image field: %s",
    (source) => {
      expect(() =>
        parseElementsSettings({
          elements: [
            { id: "image", type: "image", image: { media_content_id: source } },
          ],
        }),
      ).toThrow(
        expect.objectContaining({ elementId: "image", field: "image" }),
      );
    },
  );
  it("reports the element and exact unsafe property while accepting incomplete native actions", () => {
    const action = parseElementsSettings({
      elements: [{ ...icon, tap_action: { action: undefined } }],
    }).elements[0]!;
    expect(action.tap_action).toEqual({});
    for (const [field, value] of [
      ["target", { entity_id: () => undefined }],
      ["data", { value: Symbol("bad") }],
    ] as const) {
      expect(() =>
        parseElementsSettings({
          elements: [{ id: "button", type: "action-button", [field]: value }],
        }),
      ).toThrow(expect.objectContaining({ elementId: "button", field }));
    }
    expect(() =>
      parseElementsSettings({
        elements: [{ ...icon, style: { left: "-1%" } }],
      }),
    ).toThrow(
      expect.objectContaining({
        elementId: "porch",
        field: "style.left",
        position: true,
      }),
    );
    expect(() =>
      parseElementsSettings({
        elements: [{ ...icon, camera_image: "camera.front" }],
      }),
    ).toThrow(
      expect.objectContaining({ elementId: "porch", field: "camera_image" }),
    );
    expect(() => parseElementsSettings({ elements: [icon, icon] })).toThrow(
      expect.objectContaining({ elementId: "porch", field: "id" }),
    );
  });
  it("keeps six conditional levels independent of each element's JSON depth bound", () => {
    let nested: Record<string, unknown> = {
      ...icon,
      tap_action: {
        action: "perform-action",
        data: { a: { b: { c: { d: "ok" } } } },
      },
    };
    for (let index = 0; index < 6; index++)
      nested = {
        id: `group-${index}`,
        type: "conditional",
        conditions: [],
        elements: [nested],
      };
    const parsed = parseElementsSettings({ elements: [nested] });
    expect(() =>
      parseElementsSettings({
        elements: [
          reconcileNativeConfig(
            nativeElementConfig(parsed.elements[0]!),
            parsed.elements[0],
          ),
        ],
      }),
    ).not.toThrow();
    let tooDeep: unknown = "value";
    for (let index = 0; index < 12; index++) tooDeep = { value: tooDeep };
    expect(() =>
      parseElementsSettings({
        elements: [
          { ...icon, tap_action: { action: "perform-action", data: tooDeep } },
        ],
      }),
    ).toThrow(ElementConfigError);
    const cycle: Record<string, unknown> = {};
    cycle.loop = cycle;
    expect(() =>
      parseElementsSettings({ elements: [{ ...icon, target: cycle }] }),
    ).toThrow(expect.objectContaining({ elementId: "porch", field: "target" }));
  });
  it("renders configured conditional siblings while retaining incomplete items in the saved draft", () => {
    const parsed = parseElementsSettings({
      elements: [
        { id: "incomplete-root", type: "state-icon", entity: "" },
        {
          id: "group",
          type: "conditional",
          conditions: [{ entity: "binary_sensor.motion", state: "on" }],
          elements: [
            icon,
            { id: "incomplete-child", type: "state-icon", entity: "" },
            {
              id: "nested",
              type: "conditional",
              conditions: [],
              elements: [
                { id: "image", type: "image", image: {} },
                { ...icon, id: "nested-icon", entity: "light.back" },
              ],
            },
            {
              id: "empty",
              type: "conditional",
              conditions: [],
              elements: [{ id: "blank", type: "image" }],
            },
          ],
        },
      ],
    });
    const original = structuredClone(parsed);
    expect(elementIsComplete(parsed.elements[1]!)).toBe(false);
    const displayed = runtimeElements(parsed.elements);
    expect(displayed.map((item) => item.id)).toEqual(["group"]);
    expect(displayed[0]?.elements?.map((item) => item.id)).toEqual([
      "porch",
      "nested",
    ]);
    expect(
      displayed[0]?.elements?.[1]?.elements?.map((item) => item.id),
    ).toEqual(["nested-icon"]);
    expect(elementIsComplete(displayed[0]!)).toBe(true);
    expect(displayed[0]?.conditions).toEqual(original.elements[1]?.conditions);
    expect(parsed).toEqual(original);
    expect(() => parseElementsSettings({ elements: displayed })).not.toThrow();
  });
  it("keeps native identity during placement and hass updates and uses the owning overlay visibility", async () => {
    class NativeIcon extends HTMLElement {
      hass?: unknown;
      delegatedActions = false;
      setConfig() {}
    }
    const tag = "test-camera-native-icon";
    if (!customElements.get(tag)) customElements.define(tag, NativeIcon);
    const factory = vi.fn(() => document.createElement(tag));
    let releaseHelpers: (() => void) | undefined;
    Object.assign(window, {
      loadCardHelpers: () =>
        new Promise((resolve) => {
          releaseHelpers = () => resolve({ createHuiElement: factory });
        }),
    });
    const layer = document.createElement(CAMERA_ELEMENTS_TAG) as CameraElements;
    layer.settings = { visibility: "controls", elements: [icon] };
    document.body.append(layer);
    await layer.updateComplete;
    layer.settings = {
      visibility: "controls",
      elements: [{ ...icon, style: { ...icon.style, color: "blue" } }],
    };
    await layer.updateComplete;
    releaseHelpers!();
    await vi.waitFor(() =>
      expect(layer.shadowRoot?.querySelector(tag)).toBeInstanceOf(HTMLElement),
    );
    const node = layer.shadowRoot!.querySelector<HTMLElement>(tag);
    expect(node?.style.color).toBe("blue");
    layer.settings = {
      visibility: "controls",
      elements: [{ ...icon, style: { left: "80%", top: "10%" } }],
    };
    await layer.updateComplete;
    expect(layer.shadowRoot!.querySelector(tag)).toBe(node);
    expect(factory).toHaveBeenCalledTimes(1);
    layer.overlayVisible = false;
    await layer.updateComplete;
    expect(layer.hidden).toBe(true);
    layer.editing = true;
    layer.selectedId = "porch";
    await layer.updateComplete;
    expect(layer.hidden).toBe(false);
    expect((node as HTMLElement).inert).toBe(true);
    const moved = vi.fn();
    layer.addEventListener(CAMERA_ELEMENTS_POSITION_EVENT, moved);
    layer
      .shadowRoot!.querySelector<HTMLElement>("[data-element-id]")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
    expect(moved.mock.calls[0]?.[0].detail).toEqual({
      id: "porch",
      left: 81,
      top: 10,
    });
  });
});
