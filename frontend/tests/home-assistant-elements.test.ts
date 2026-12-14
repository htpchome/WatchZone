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
      style: {},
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
