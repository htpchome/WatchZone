import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { render } from "lit";
import { describe, expect, it, vi } from "vitest";

import { createBuiltInStageSet } from "../src/stage/built-in-stages/catalog";
import { LayoutRuntime } from "../src/stage/layout-runtime";
import { PlaceableLoader } from "../src/stage/placeable-loader";
import type { MediaDateContext } from "../src/stage/media-date-context";
import { normalizeCardConfig } from "../src/core/config";
import { activeDeviceAppearanceConfig } from "../src/features/card-layout";
import {
  ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  CAROUSEL_FRAME_TAG,
  CAROUSEL_FRAME_CHANGE_EVENT,
  DEFAULT_ACTIVITY_TOOLBAR_MODULE_NODE_ID,
  DEFAULT_ACTIVITY_STACK_NODE_ID,
  DEFAULT_REVIEWS_MODULE_NODE_ID,
  DEFAULT_CAMERA_MODULE_NODE_ID,
  DEFAULT_CAMERA_ALERTS_COMPONENT_NODE_ID,
  DEFAULT_CAMERA_NAVIGATION_MODULE_NODE_ID,
  DEFAULT_EXPORTS_MODULE_NODE_ID,
  DEFAULT_LAYOUT_ROOT_NODE_ID,
  DEFAULT_LIGHT_COMPONENT_NODE_ID,
  DEFAULT_PTZ_COMPONENT_NODE_ID,
  DEFAULT_PTZ_PANEL_COMPONENT_NODE_ID,
  DEFAULT_PTZ_PANEL_MODULE_NODE_ID,
  DEFAULT_RECORDINGS_MODULE_NODE_ID,
  DEFAULT_TALK_COMPONENT_NODE_ID,
  STANDARD_CAMERA_LAYOUT_ROOT_NODE_ID,
  STANDARD_CAMERA_MODULE_NODE_ID,
  STANDARD_LIGHT_COMPONENT_NODE_ID,
  STANDARD_PTZ_COMPONENT_NODE_ID,
  STANDARD_TALK_COMPONENT_NODE_ID,
  TOOLBAR_MODULE_TYPE,
} from "../src/core/constants";
import {
  companionStageLayoutProfile,
  STAGE_LAYOUT_COMPANION_MOBILE,
  STAGE_LAYOUT_PHONE_BROWSER,
  stageLayoutProfile,
  stageNodes,
  validateStageCatalog,
  validateStageDesign,
  validateStageFlow,
  type StageContainerNode,
  type StageDesignDocument,
  type StageModuleNode,
  type StageStackNode,
  type StageVariant,
} from "../src/stage/layout";
import type {
  ComponentDefinition,
  ModuleDefinition,
} from "../src/stage/placeable";

const sharedStageV4Fixture = JSON.parse(
  readFileSync(resolve("../tests/fixtures/stage-design-v4.json"), "utf8"),
) as unknown;

class RuntimeHost {
  public readonly controllers: Array<{
    hostConnected?(): void;
    hostDisconnected?(): void;
    hostUpdated?(): void;
  }> = [];
  public requestUpdate = vi.fn();
  public readonly updateComplete = Promise.resolve(true);

  public addController(controller: (typeof this.controllers)[number]): void {
    this.controllers.push(controller);
  }

  public removeController(controller: (typeof this.controllers)[number]): void {
    const index = this.controllers.indexOf(controller);
    if (index >= 0) this.controllers.splice(index, 1);
  }

  public connect(): void {
    for (const controller of this.controllers) controller.hostConnected?.();
  }

  public updated(): void {
    for (const controller of this.controllers) controller.hostUpdated?.();
  }
}

describe("layout composition", () => {
  it("selects one Companion Stage profile from authoritative orientation", () => {
    expect(companionStageLayoutProfile(true)).toEqual({
      presentation: "compact",
      variantName: "phone",
    });
    expect(companionStageLayoutProfile(false)).toEqual({
      presentation: "wide-short",
      variantName: "default",
    });
  });

  it("classifies compact, regular, and short-wide Stage presentations", () => {
    expect(stageLayoutProfile(390, 844)).toEqual({
      presentation: "compact",
      variantName: "phone",
    });
    expect(stageLayoutProfile(844, 390)).toEqual({
      presentation: "wide-short",
      variantName: "default",
    });
    expect(stageLayoutProfile(1024, 768)).toEqual({
      presentation: "regular",
      variantName: "default",
    });
  });

  it("separates phone-browser and Companion mobile Stage policy", () => {
    expect(stageLayoutProfile(844, 390, STAGE_LAYOUT_PHONE_BROWSER)).toEqual({
      presentation: "compact",
      variantName: "phone",
    });
    expect(stageLayoutProfile(390, 844, STAGE_LAYOUT_COMPANION_MOBILE)).toEqual(
      {
        presentation: "compact",
        variantName: "phone",
      },
    );
    expect(
      stageLayoutProfile(768, 1024, STAGE_LAYOUT_COMPANION_MOBILE),
    ).toEqual({
      presentation: "compact",
      variantName: "phone",
    });
    expect(stageLayoutProfile(844, 390, STAGE_LAYOUT_COMPANION_MOBILE)).toEqual(
      {
        presentation: "wide-short",
        variantName: "default",
      },
    );
    expect(
      stageLayoutProfile(1024, 768, STAGE_LAYOUT_COMPANION_MOBILE),
    ).toEqual({
      presentation: "wide-short",
      variantName: "default",
    });
  });

  it("builds an empty layout without a privileged camera node", () => {
    const layout = builtInStage(normalizeCardConfig({}));

    expect(defaultVariant(layout)).toEqual({
      root: {
        children: [],
        columns: 12,
        id: DEFAULT_LAYOUT_ROOT_NODE_ID,
        kind: "container",
        rows: ["content", "content"],
      },
    });
  });

  it("seeds a stable camera module node from the initial card input", () => {
    const layout = builtInStage(
      normalizeCardConfig({ camera_entity: "camera.front" }),
    );

    const children = defaultVariant(layout).root.children;
    expect(children).toHaveLength(3);
    expect(children[0].node).toMatchObject({
      id: DEFAULT_CAMERA_MODULE_NODE_ID,
      kind: "module",
      moduleType: "camera",
      config: {
        cameras: [{ entityId: "camera.front" }],
        roundedCorners: true,
        shadowStyle: "medium",
        retentionPreference: "automatic",
        transition: "slide",
      },
    });
    expect(
      children.find(
        ({ node }) =>
          node.kind === "module" &&
          node.id === DEFAULT_CAMERA_NAVIGATION_MODULE_NODE_ID,
      )?.node,
    ).toMatchObject({
      id: DEFAULT_CAMERA_NAVIGATION_MODULE_NODE_ID,
      kind: "module",
      moduleType: "camera-navigation",
      config: {
        roundedCorners: true,
        shadows: true,
        targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
      },
    });
    expect(
      findStack(defaultVariant(layout).root, DEFAULT_ACTIVITY_STACK_NODE_ID),
    ).toMatchObject({
      id: DEFAULT_ACTIVITY_STACK_NODE_ID,
      kind: "stack",
      children: [
        {
          id: DEFAULT_REVIEWS_MODULE_NODE_ID,
          kind: "module",
          moduleType: "reviews",
        },
        {
          id: DEFAULT_RECORDINGS_MODULE_NODE_ID,
          kind: "stack",
          presentation: "tabs",
          navigation: { icon: "movie", labelKey: "navigation.recordings" },
          children: [
            { kind: "module", moduleType: "recording-hourly" },
            { kind: "module", moduleType: "recording-timeline" },
            { kind: "module", moduleType: "recording-details" },
            { kind: "module", moduleType: "recording-events" },
          ],
        },
        {
          id: DEFAULT_EXPORTS_MODULE_NODE_ID,
          kind: "module",
          moduleType: "exports",
        },
      ],
    });
    expect(
      findModule(defaultVariant(layout).root, TOOLBAR_MODULE_TYPE),
    ).toMatchObject({
      config: {},
      id: DEFAULT_ACTIVITY_TOOLBAR_MODULE_NODE_ID,
      kind: "module",
      moduleType: TOOLBAR_MODULE_TYPE,
    });
    expect(activityModules(layout)).toHaveLength(6);
    for (const module of activityModules(layout)) {
      expect(module.config).toMatchObject({
        roundedCorners: true,
        shadows: true,
        targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
      });
    }
    expect(activityModuleOfType(layout, "reviews").config).toMatchObject({
      activityThumbnailOutlineMode: "both",
      displayEventTypeBadges: true,
      displayObjectBadges: true,
      displayZone: true,
      historyDays: 5,
      hoverPreviewEnabled: true,
    });
    expect(activityModuleOfType(layout, "exports").config).toMatchObject({
      hoverPreviewEnabled: true,
    });
  });

  it("adds camera preview after the unchanged Full Stage landing pages", () => {
    const config = normalizeCardConfig({
      cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.side" }],
    });
    const set = createBuiltInStageSet(config);
    expect(set.flow).toEqual({
      default: ["wzc:default-stage", "wzc:default-preview-stage"],
      phone: ["wzc:default-mobile-stage", "wzc:default-preview-stage"],
    });
    const preview = set.designs.find(
      ({ id }) => id === "wzc:default-preview-stage",
    )!;
    expect(preview.profiles).toEqual(["standard", "mobile"]);
    for (const variant of Object.values(preview.variants)) {
      expect(collectModuleTypes(variant!.root)).toEqual([
        "camera-navigation",
        "camera_preview",
      ]);
      const module = findModule(variant!.root, "camera_preview");
      expect(module.config).toEqual({
        cameras: config.cameras,
        preview_page: config.preview_page,
        mobile_data_saving: false,
        preview_camera_rounded_corners: true,
        preview_camera_shadows: true,
      });
      expect(
        findModule(variant!.root, "camera-navigation").config,
      ).toMatchObject({ targetModuleId: module.id });
    }
  });

  it("hydrates Preview appearance from its own device choices without inheriting Camera", () => {
    const config = normalizeCardConfig({
      camera_rounded_corners: false,
      camera_shadows: true,
      camera_rounded_corners_phone: true,
      camera_shadows_phone: false,
      preview_camera_rounded_corners: true,
      preview_camera_shadows: false,
      preview_camera_rounded_corners_phone: false,
      preview_camera_shadows_phone: true,
    });
    for (const phone of [false, true]) {
      const stage = createBuiltInStageSet(
        activeDeviceAppearanceConfig(config, phone),
      ).designs.find(({ id }) => id === "wzc:default-preview-stage")!;
      for (const variant of Object.values(stage.variants))
        expect(
          findModule(variant!.root, "camera_preview").config,
        ).toMatchObject({
          preview_camera_rounded_corners: !phone,
          preview_camera_shadows: phone,
        });
    }
  });

  it("omits Events from every built-in Full Stage variant", () => {
    const stageSet = createBuiltInStageSet(
      normalizeCardConfig({ camera_entity: "camera.front" }),
    );

    for (const design of stageSet.designs) {
      for (const variant of Object.values(design.variants)) {
        expect(variant && collectModuleTypes(variant.root)).not.toContain(
          "events",
        );
      }
    }
  });

  it("gates the camera-only flow to the standard camera design", () => {
    const stageSet = createBuiltInStageSet(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [{ entity_id: "light.porch" }],
            ptz_enabled: true,
            two_way_talk_enabled: true,
          },
        ],
        stage_type: "camera_only",
      }),
    );
    expect(stageSet.designs).toHaveLength(1);
    expect(stageSet.flow).toEqual({
      default: ["wzc:standard-camera-stage"],
      phone: ["wzc:standard-camera-stage"],
    });
    const design = stageSet.designs[0];
    expect(design?.stageType).toBe("camera_only");
    const root = design && defaultVariant(design).root;
    expect(root).toMatchObject({
      id: STANDARD_CAMERA_LAYOUT_ROOT_NODE_ID,
      rows: ["fraction"],
    });
    expect(root?.children).toHaveLength(2);
    expect(root?.children[1]?.node).toMatchObject({
      kind: "stack",
      presentation: "carousel",
      targetModuleId: STANDARD_CAMERA_MODULE_NODE_ID,
      children: [
        { moduleType: "reviews", config: { presentation: "thumbnail" } },
        {
          kind: "stack",
          navigation: { labelKey: "navigation.recordings" },
          children: [
            {
              moduleType: "recording-hourly",
              config: { presentation: "thumbnail" },
            },
          ],
        },
        { moduleType: "exports", config: { presentation: "thumbnail" } },
      ],
    });
    const camera = root?.children[0]?.node;
    expect(camera).toMatchObject({
      id: STANDARD_CAMERA_MODULE_NODE_ID,
      kind: "module",
      moduleType: "camera",
    });
    if (!camera || camera.kind !== "module") {
      throw new Error("Expected the standard camera module.");
    }
    expect(camera.slots?.controls?.map(({ id }) => id)).toEqual([
      STANDARD_LIGHT_COMPONENT_NODE_ID,
      STANDARD_TALK_COMPONENT_NODE_ID,
      STANDARD_PTZ_COMPONENT_NODE_ID,
    ]);
  });

  it("hydrates the minimal stage with only the first presentation item's main camera", () => {
    const stageSet = createBuiltInStageSet(
      normalizeCardConfig({
        cameras: [
          {
            additional_camera: {
              entity_id: "camera.porch",
              layout: "side_by_side",
            },
            entity_id: "camera.doorbell",
            title: "Doorbell",
          },
          { entity_id: "camera.porch", title: "Porch" },
          { entity_id: "camera.driveway", title: "Driveway" },
        ],
        stage_type: "minimal_camera_only",
      }),
    );

    expect(stageSet.flow).toEqual({
      default: ["wzc:minimal-camera-stage"],
      phone: ["wzc:minimal-camera-stage"],
    });
    expect(stageSet.designs).toHaveLength(1);
    const module = moduleAt(stageSet.designs[0]!, 0);
    expect(module).toMatchObject({
      moduleType: "camera-minimal",
      config: {
        camera: { entityId: "camera.doorbell", title: "" },
        doubleTapAction: { action: "none" },
        holdAction: { action: "none" },
        menuPosition: "top_left",
        tapAction: { action: "open-live-view" },
      },
    });
  });

  it("hydrates the configured carousel transition into the camera module", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front" }],
        slide_transition: "fade",
      }),
    );

    expect(moduleAt(layout, 0).config).toMatchObject({ transition: "fade" });
  });

  it("maps event badge visibility at the reviews module boundary", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        camera_entity: "camera.front",
        display_event_type_badges: false,
        display_object_badges: false,
        display_zone: false,
      }),
    );

    for (const module of reviewModules(layout)) {
      expect(module.config).toMatchObject({
        displayEventTypeBadges: false,
        displayObjectBadges: false,
        displayZone: false,
      });
    }
  });

  it("maps the configured event history range at the reviews module boundary", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        camera_entity: "camera.front",
        event_history_days: 12,
      }),
    );

    for (const module of reviewModules(layout)) {
      expect(module.config).toMatchObject({ historyDays: 12 });
    }
    expect(
      activityModuleOfType(layout, "recording-hourly").config,
    ).not.toHaveProperty("historyDays");
  });

  it("maps camera bar appearance at the navigation module boundary", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        camera_entity: "camera.front",
        camera_bar_rounded_corners: false,
        camera_bar_shadows: false,
      }),
    );
    const navigation = moduleOfType(layout, "camera-navigation");
    expect(navigation.config).toMatchObject({
      roundedCorners: false,
      shadows: false,
      targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
    });
  });

  it("keeps slideshow independent from the optional camera switcher overlay", () => {
    const switcherDisabled = builtInStage(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
      }),
    );
    expect(moduleAt(switcherDisabled, 0).slots?.overlay).toEqual([
      expect.objectContaining({
        componentType: "slideshow",
        config: { targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID },
        kind: "component",
        overlayRegion: "top",
      }),
      expect.objectContaining({
        componentType: "activity_alerts",
        config: {
          targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
          presentation: "overlay",
        },
        id: DEFAULT_CAMERA_ALERTS_COMPONENT_NODE_ID,
        overlayRegion: "top",
      }),
    ]);

    const switcherEnabled = builtInStage(
      normalizeCardConfig({
        camera_switcher_overlay: true,
        cameras: [{ entity_id: "camera.front" }, { entity_id: "camera.back" }],
      }),
    );
    expect(moduleAt(switcherEnabled, 0).slots?.overlay).toEqual([
      expect.objectContaining({
        componentType: "slideshow",
        config: { targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID },
        kind: "component",
        overlayRegion: "top",
      }),
      expect.objectContaining({
        componentType: "camera_switcher",
        config: { targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID },
        kind: "component",
        overlayRegion: "top",
      }),
      expect.objectContaining({
        componentType: "activity_alerts",
        config: {
          targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
          presentation: "overlay",
        },
        id: DEFAULT_CAMERA_ALERTS_COMPONENT_NODE_ID,
        overlayRegion: "top",
      }),
    ]);
  });

  it.each([true, false])(
    "shares activity tile appearance across Reviews, Recordings and Exports (%s)",
    (enabled) => {
      const layout = builtInStage(
        normalizeCardConfig({
          camera_entity: "camera.front",
          event_rounded_corners: enabled,
          event_shadows: enabled,
        }),
      );
      for (const module of activityModules(layout)) {
        expect(module.config).toMatchObject({
          roundedCorners: enabled,
          shadows: enabled,
        });
      }
    },
  );

  it("maps camera appearance once at the camera module boundary", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        camera_entity: "camera.front",
        camera_rounded_corners: false,
        camera_shadows: false,
      }),
    );
    const cameraNode = moduleAt(layout, 0);

    expect(cameraNode.config).toMatchObject({
      cameras: [{ entityId: "camera.front" }],
      roundedCorners: false,
      shadowStyle: "none",
    });
    expect(
      (cameraNode.config as { cameras: readonly unknown[] }).cameras[0],
    ).not.toHaveProperty("roundedCorners");
  });

  it("composes independent talk controls in the wide activity toolbar", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [
          { entity_id: "camera.front", two_way_talk_enabled: true },
          { entity_id: "camera.back" },
        ],
      }),
    );

    const toolbar = moduleOfType(layout, TOOLBAR_MODULE_TYPE);
    expect(toolbar.slots?.center).toHaveLength(1);
    expect(toolbar.slots?.center?.[0]).toMatchObject({
      id: DEFAULT_TALK_COMPONENT_NODE_ID,
      kind: "component",
      componentType: "two_way_talk",
      config: {
        cameras: [{ connection: "home_assistant", entityId: "camera.front" }],
        presentation: "standard",
      },
    });
  });

  it("composes linked lights in the wide activity toolbar", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [
              { entity_id: "light.porch", icon: "mdi:coach-lamp" },
              { entity_id: "light.driveway" },
            ],
          },
          {
            entity_id: "camera.back",
            lights: [{ entity_id: "light.yard" }],
          },
        ],
      }),
    );

    const toolbar = moduleOfType(layout, TOOLBAR_MODULE_TYPE);
    expect(toolbar.slots?.trailing?.[0]).toMatchObject({
      id: DEFAULT_LIGHT_COMPONENT_NODE_ID,
      kind: "component",
      componentType: "light_control",
      config: {
        cameras: [
          {
            cameraEntityId: "camera.front",
            lights: [
              { entityId: "light.porch", icon: "mdi:coach-lamp" },
              { entityId: "light.driveway" },
            ],
          },
          {
            cameraEntityId: "camera.back",
            lights: [{ entityId: "light.yard" }],
          },
        ],
        presentation: "standard",
      },
    });
  });

  it("keeps Talk in the toolbar while Light moves at the 600px Stage variant", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [{ entity_id: "light.porch" }],
            two_way_talk_enabled: true,
          },
        ],
      }),
    );
    const wideToolbar = moduleOfType(layout, TOOLBAR_MODULE_TYPE);
    expect(
      wideToolbar.slots?.trailing
        ?.filter(({ componentType }) => componentType === "light_control")
        .concat(wideToolbar.slots?.center ?? [])
        .map(({ componentType, config, id }) => ({
          componentType,
          config,
          id,
        })),
    ).toMatchObject([
      {
        componentType: "light_control",
        config: { presentation: "standard" },
        id: DEFAULT_LIGHT_COMPONENT_NODE_ID,
      },
      {
        componentType: "two_way_talk",
        config: { presentation: "standard" },
        id: DEFAULT_TALK_COMPONENT_NODE_ID,
      },
    ]);

    const phone = layout.variants.phone;
    if (!phone) throw new Error("Expected the built-in phone variant.");
    const phoneCamera = findModule(phone.root, "camera");
    const phoneToolbar = findModule(phone.root, TOOLBAR_MODULE_TYPE);
    expect(phoneToolbar.slots?.center).toMatchObject([
      {
        componentType: "two_way_talk",
        config: { presentation: "standard" },
        id: DEFAULT_TALK_COMPONENT_NODE_ID,
      },
    ]);
    expect(
      phoneCamera.slots?.controls?.map(({ componentType, config, id }) => ({
        componentType,
        config,
        id,
      })),
    ).toMatchObject([
      {
        componentType: "light_control",
        config: { presentation: "overlay" },
        id: DEFAULT_LIGHT_COMPONENT_NODE_ID,
      },
    ]);
  });

  it.each([
    { isPhone: true, isCompanionApp: true },
    { isPhone: true, isCompanionApp: false },
    { isPhone: false, isCompanionApp: true },
  ])(
    "keeps mobile Talk over video only in Companion phone landscape: %o",
    (client) => {
      const config = normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.front",
            lights: [{ entity_id: "light.porch" }],
            two_way_talk_enabled: true,
          },
        ],
      });
      const layout = mobileBuiltInStage(config, client);
      for (const name of ["default", "phone"] as const) {
        const variant = layout.variants[name]!;
        const camera = findModule(variant.root, "camera");
        const toolbar = findModule(variant.root, TOOLBAR_MODULE_TYPE);
        const overlay =
          client.isPhone && client.isCompanionApp && name === "default";
        expect(
          camera.slots?.controls?.filter(
            ({ componentType }) => componentType === "light_control",
          ),
        ).toMatchObject([{ config: { presentation: "overlay" } }]);
        const cameraTalk =
          camera.slots?.controls?.filter(
            ({ componentType }) => componentType === "two_way_talk",
          ) ?? [];
        const toolbarTalk =
          toolbar.slots?.center?.filter(
            ({ componentType }) => componentType === "two_way_talk",
          ) ?? [];
        expect(cameraTalk).toHaveLength(overlay ? 1 : 0);
        expect(toolbarTalk).toHaveLength(overlay ? 0 : 1);
        expect([...cameraTalk, ...toolbarTalk]).toMatchObject([
          {
            id: DEFAULT_TALK_COMPONENT_NODE_ID,
            config: { presentation: overlay ? "overlay" : "standard" },
          },
        ]);
      }
    },
  );

  it("composes provider-resolved PTZ in the trailing controls region", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [
          { entity_id: "camera.front", ptz_enabled: true, ptz_rotation: 90 },
          {
            connection: "frigate_go2rtc",
            entity_id: "camera.back",
            ptz_enabled: true,
          },
        ],
      }),
    );

    const camera = moduleAt(layout, 0);
    expect(camera?.slots?.overlay).toEqual([
      expect.objectContaining({ componentType: "slideshow" }),
      expect.objectContaining({
        componentType: "activity_alerts",
        config: {
          targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
          presentation: "overlay",
        },
        id: DEFAULT_CAMERA_ALERTS_COMPONENT_NODE_ID,
        overlayRegion: "top",
      }),
    ]);
    expect(camera?.slots?.controls?.[0]).toMatchObject({
      id: DEFAULT_PTZ_COMPONENT_NODE_ID,
      kind: "component",
      componentType: "ptz",
      controlRegion: "trailing",
      config: {
        cameras: [
          {
            entityId: "camera.front",
            provider: "home_assistant",
            rotation: 90,
          },
          { entityId: "camera.back", provider: "frigate_go2rtc" },
        ],
        initialState: "closed",
      },
    });
    const panel = findModule(defaultVariant(layout).root, "ptz-panel");
    expect(panel).toMatchObject({
      id: DEFAULT_PTZ_PANEL_MODULE_NODE_ID,
      kind: "module",
      moduleType: "ptz-panel",
      config: {
        cameraEntityIds: ["camera.front", "camera.back"],
        targetModuleId: DEFAULT_CAMERA_MODULE_NODE_ID,
      },
    });
    expect(panel?.slots?.content?.[0]).toMatchObject({
      id: DEFAULT_PTZ_PANEL_COMPONENT_NODE_ID,
      componentType: "ptz",
      config: {
        cameras: [
          {
            entityId: "camera.front",
            provider: "home_assistant",
            rotation: 90,
          },
          { entityId: "camera.back", provider: "frigate_go2rtc" },
        ],
        initialState: "open",
        presentation: "panel",
      },
    });
  });

  it("hydrates grouped cameras while keeping talk and PTZ on the main camera", () => {
    const layout = builtInStage(
      normalizeCardConfig({
        cameras: [
          {
            additional_camera: {
              entity_id: "camera.driveway",
              layout: "side_by_side",
            },
            entity_id: "camera.porch",
            title: "Group A/B",
            lights: [{ entity_id: "light.porch" }],
            ptz_enabled: true,
            two_way_talk_enabled: true,
          },
          { entity_id: "camera.driveway" },
        ],
      }),
    );
    const camera = moduleAt(layout, 0);
    const toolbar = moduleOfType(layout, TOOLBAR_MODULE_TYPE);

    expect(camera.config).toMatchObject({
      groups: [
        {
          id: "camera.porch",
          label: "Group A/B",
          layout: "side_by_side",
          mainEntityId: "camera.porch",
          secondaryEntityId: "camera.driveway",
        },
      ],
    });
    expect(
      toolbar.slots?.center?.find(
        ({ componentType }) => componentType === "two_way_talk",
      )?.config,
    ).toEqual({
      cameras: [{ connection: "home_assistant", entityId: "camera.porch" }],
      presentation: "standard",
    });
    expect(
      camera.slots?.controls?.find(
        ({ componentType }) => componentType === "ptz",
      )?.config,
    ).toMatchObject({
      cameras: [{ entityId: "camera.porch", provider: "home_assistant" }],
    });
    expect(
      toolbar.slots?.trailing?.find(
        ({ componentType }) => componentType === "light_control",
      )?.config,
    ).toMatchObject({
      cameras: [
        {
          cameraEntityId: "camera.porch",
          lights: [{ entityId: "light.porch" }],
        },
      ],
    });
  });

  it("uses the configured PTZ destination and removes a disabled overlay", () => {
    const closedLayout = builtInStage(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", ptz_enabled: true }],
        ptz_overlay_control: "side_drawer",
      }),
    );
    const closedCamera = moduleAt(closedLayout, 0);
    expect(closedCamera.slots?.controls?.[0]?.config).toMatchObject({
      initialState: "closed",
      presentation: "drawer",
    });

    const hiddenLayout = builtInStage(
      normalizeCardConfig({
        cameras: [{ entity_id: "camera.front", ptz_enabled: true }],
        ptz_overlay_control: "none",
      }),
    );
    const hiddenCamera = moduleAt(hiddenLayout, 0);
    expect(
      hiddenCamera.slots?.controls?.some(
        ({ componentType }) => componentType === "ptz",
      ) ?? false,
    ).toBe(false);
  });

  it("rejects duplicate stable node IDs", () => {
    expect(() => validateStageDesign(stageWithNodes("same", "same"))).toThrow(
      "Invalid Stage: node.duplicate:same",
    );
  });

  it("matches the shared version four contract", () => {
    expect(validateStageDesign(sharedStageV4Fixture)).toEqual(
      sharedStageV4Fixture,
    );
  });

  it("rejects unknown slots instead of silently dropping them", () => {
    const valid = validateStageDesign(sharedStageV4Fixture);
    const variant = valid.variants.default;
    expect(variant).toBeDefined();
    const placement = variant?.root.children[0];
    expect(placement?.node.kind).toBe("module");
    if (!variant || !placement || placement.node.kind !== "module") return;
    const invalid = {
      ...valid,
      variants: {
        ...valid.variants,
        default: {
          root: {
            ...variant.root,
            children: [
              {
                ...placement,
                node: {
                  ...placement.node,
                  slots: { ...placement.node.slots, unknown: [] },
                },
              },
              ...variant.root.children.slice(1),
            ],
          },
        },
      },
    };

    expect(() => validateStageDesign(invalid)).toThrow(
      "Invalid Stage: slot.unknown:unknown",
    );
  });

  it("keeps physical-client profiles independent from responsive variants", () => {
    const mobile = {
      ...layoutWithModules("phone-node"),
      id: "phone-stage",
      profiles: ["mobile"],
    } as const;

    expect(validateStageDesign(mobile).profiles).toEqual(["mobile"]);
    expect(validateStageDesign(mobile).variants.default).toBeDefined();
    expect(validateStageDesign(mobile).variants.phone).toBeDefined();
    expect(() =>
      validateStageDesign({ ...layoutWithModules("node"), variants: {} }),
    ).toThrow("Invalid Stage: variants.empty");
    expect(() =>
      validateStageDesign({ ...layoutWithModules("node"), profiles: [] }),
    ).toThrow("Invalid Stage: profiles");
  });

  it("validates ordered standard and mobile flows against eligibility", () => {
    const shared = layoutWithModules("shared-node");
    const mobile = {
      ...layoutWithModules("phone-node"),
      id: "phone-stage",
      profiles: ["mobile"],
    } as const;
    const catalog = validateStageCatalog([shared, mobile]);

    expect(
      validateStageFlow(
        {
          default: [shared.id],
          phone: [mobile.id, shared.id],
        },
        catalog,
      ),
    ).toEqual({
      default: [shared.id],
      phone: [mobile.id, shared.id],
    });
    expect(() =>
      validateStageFlow({ default: [mobile.id], phone: [shared.id] }, catalog),
    ).toThrow(`Invalid Stage: flow.profile:${mobile.id}`);
  });

  it("lands on the first flow entry and selects another validated stage", () => {
    const first = { ...layoutWithModules("first-node"), id: "first-stage" };
    const second = { ...layoutWithModules("second-node"), id: "second-stage" };
    const runtime = new LayoutRuntime(new RuntimeHost());
    const container = document.createElement("div");

    runtime.setStageSet([first, second], {
      default: [first.id, second.id],
      phone: [second.id, first.id],
    });
    render(runtime.render(), container);
    expect(container.querySelector(".stage-grid")).toBeNull();

    runtime.setLayoutProfile(stageLayoutProfile(1024, 768));
    render(runtime.render(), container);
    expect(
      container.querySelector(".stage-grid")?.getAttribute("data-stage-design"),
    ).toBe(first.id);

    expect(runtime.showStage(second.id)).toBe(true);
    render(runtime.render(), container);
    expect(
      container.querySelector(".stage-grid")?.getAttribute("data-stage-design"),
    ).toBe(second.id);

    runtime.setFlowProfile("phone");
    render(runtime.render(), container);
    expect(
      container.querySelector(".stage-grid")?.getAttribute("data-stage-design"),
    ).toBe(second.id);
    runtime.setLayoutProfile(stageLayoutProfile(500, 800));
    render(runtime.render(), container);
    expect(
      container.querySelector(".stage-grid")?.getAttribute("data-stage-design"),
    ).toBe(second.id);
    expect(runtime.showStage(first.id)).toBe(true);
    runtime.setFlowProfile("default");
    render(runtime.render(), container);
    expect(
      container.querySelector(".stage-grid")?.getAttribute("data-stage-design"),
    ).toBe(second.id);
    expect(runtime.showStage("missing-stage")).toBe(false);
  });

  it("routes preview camera intent through Stage and delivers a physical A/B selection after mount", async () => {
    const stageSet = createBuiltInStageSet(
      normalizeCardConfig({
        cameras: [
          {
            entity_id: "camera.main",
            group_name: "Group A/B",
            additional_camera: {
              entity_id: "camera.secondary",
              layout: "side_by_side",
            },
          },
          { entity_id: "camera.secondary" },
        ],
      }),
    );
    let navigation:
      | import("../src/stage/stage-navigation-context").StageNavigationContext
      | undefined;
    const physical = vi.fn();
    const definition = (type: string): ModuleDefinition => ({
      type,
      contextKeys: ["stageNavigation", "cameraSelection"],
      createElement: () => document.createElement("article"),
      define: async () => undefined,
      getEntityIds: () => [],
      validateConfig: (value) => value,
      updateElement: (element, _config, context) => {
        navigation = context.stageNavigation;
        if (type === "camera")
          context.cameraSelection.publish(
            context.placeableId,
            element,
            { items: [] },
            vi.fn(),
            undefined,
            undefined,
            undefined,
            physical,
          );
      },
    });
    const loader = new PlaceableLoader(
      Object.fromEntries(
        [
          "camera",
          "camera_preview",
          "camera-navigation",
          "toolbar",
          "reviews",
          "recording-hourly",
          "recording-timeline",
          "recording-details",
          "recording-events",
          "exports",
        ].map((type) => [type, { load: async () => definition(type) }]),
      ),
    );
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader, new PlaceableLoader({}));
    runtime.setLayoutProfile(stageLayoutProfile(1024, 768));
    runtime.setStageSet(stageSet.designs, stageSet.flow);
    host.connect();
    await vi.waitFor(() => expect(navigation?.previewAvailable).toBe(true));
    expect(navigation!.openPreview()).toBe(true);
    await vi.waitFor(() => expect(navigation?.previewActive).toBe(true));
    expect(navigation!.openCamera("camera.missing")).toBe(false);
    expect(navigation!.openCamera("camera.secondary")).toBe(true);
    await vi.waitFor(() =>
      expect(physical).toHaveBeenCalledWith({
        entityId: "camera.secondary",
        takeover: false,
        kind: "physical",
      }),
    );
    await vi.waitFor(() => expect(navigation?.previewActive).toBe(false));
  });

  it("loads referenced module types once and preserves elements by node ID", async () => {
    const load = vi.fn();
    const definition: ModuleDefinition<Record<string, string>> = {
      type: "test",
      createElement: () => document.createElement("article"),
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: (element, config) => {
        element.dataset.value = config.value;
      },
      validateConfig: (value) => value as Record<string, string>,
    };
    load.mockResolvedValue(definition);
    const loader = new PlaceableLoader({ test: { load } });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader);
    const container = document.createElement("div");
    host.connect();
    setRuntimeStage(runtime, layoutWithModules("first", "second"));
    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelectorAll("article")).toHaveLength(2);
    });
    host.updated();
    const before = [...container.querySelectorAll("article")];

    setRuntimeStage(runtime, layoutWithModules("second", "first"));
    render(runtime.render(), container);
    const after = [...container.querySelectorAll("article")];

    expect(load).toHaveBeenCalledOnce();
    expect(before).toHaveLength(2);
    expect(after).toEqual([before[1], before[0]]);
    expect(after.map(({ dataset }) => dataset.value)).toEqual([
      "second",
      "first",
    ]);
  });

  it("publishes Stage presentation changes to loaded placeables", async () => {
    const definition: ModuleDefinition<Record<string, string>> = {
      type: "test",
      createElement: () => document.createElement("article"),
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: (element, _config, context) => {
        element.dataset.presentation = context.stagePresentation ?? "";
      },
      validateConfig: (value) => value as Record<string, string>,
    };
    const loader = new PlaceableLoader({
      test: { load: async () => definition },
    });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader);
    const container = document.createElement("div");
    host.connect();
    setRuntimeStage(runtime, layoutWithModules("first"));

    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("article")?.dataset.presentation).toBe(
        "regular",
      );
    });

    runtime.setLayoutProfile(stageLayoutProfile(1024, 500));
    render(runtime.render(), container);
    expect(container.querySelector("article")?.dataset.presentation).toBe(
      "wide-short",
    );
  });

  it("keeps only the selected carousel collection warm while hiding its closed frame and camera header only when open", async () => {
    const base = layoutWithModules("camera");
    const root = defaultVariant(base).root;
    const design = validateStageDesign({
      ...base,
      variants: {
        default: {
          root: {
            ...root,
            children: [
              {
                ...root.children[0],
                node: { ...root.children[0]!.node, moduleType: "camera" },
              },
              {
                grid: root.children[0]!.grid,
                node: {
                  kind: "stack",
                  id: "rail",
                  presentation: "carousel",
                  targetModuleId: "camera",
                  children: [
                    {
                      id: "reviews",
                      kind: "module",
                      moduleType: "reviews",
                      config: {},
                    },
                    {
                      id: "exports",
                      kind: "module",
                      moduleType: "exports",
                      config: {},
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    });
    const definition = (type: string): ModuleDefinition => ({
      type,
      createElement: () =>
        Object.assign(document.createElement("article"), { id: type }),
      define: async () => undefined,
      getEntityIds: () => [],
      validateConfig: (value) => value,
      updateElement: (element, _config, context) => {
        element.dataset.headerHidden = String(context.cameraHeaderHidden);
      },
    });
    const reviews = vi.fn(async () => definition("reviews"));
    const exportsLoad = vi.fn(async () => definition("exports"));
    const modules = new PlaceableLoader({
      camera: { load: async () => definition("camera") },
      reviews: { load: reviews },
      exports: { load: exportsLoad },
    });
    const components = new PlaceableLoader({
      activity_calendar: { load: async () => definition("calendar") },
      activity_filter: { load: async () => definition("filter") },
    });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, modules, components);
    const container = document.createElement("div");
    host.connect();
    setRuntimeStage(runtime, design);
    await vi.waitFor(
      () => {
        render(runtime.render(), container);
        expect(container.querySelector("#camera")).toBeTruthy();
        expect(container.querySelector(CAROUSEL_FRAME_TAG)).toBeTruthy();
      },
      { timeout: 5000 },
    );
    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("#reviews")).toBeTruthy();
    });
    expect(reviews).toHaveBeenCalledOnce();
    expect(exportsLoad).not.toHaveBeenCalled();
    const change = (open: boolean, id?: string) => {
      container.querySelector(CAROUSEL_FRAME_TAG)!.dispatchEvent(
        new CustomEvent(CAROUSEL_FRAME_CHANGE_EVENT, {
          detail: { open, id },
        }),
      );
      render(runtime.render(), container);
    };
    change(true, "reviews");
    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("#reviews")).toBeTruthy();
    });
    const first = container.querySelector("#reviews");
    expect(
      container.querySelector<HTMLElement>("#camera")?.dataset.headerHidden,
    ).toBe("true");
    change(false);
    expect(container.querySelector("#reviews")).toBe(first);
    expect(
      container.querySelector<HTMLElement>("#camera")?.dataset.headerHidden,
    ).toBe("false");
    change(true);
    expect(container.querySelector("#reviews")).toBe(first);
    expect(reviews).toHaveBeenCalledOnce();
    expect(exportsLoad).not.toHaveBeenCalled();
  });

  it("shows one stacked module at a time and preserves visited elements", async () => {
    let dateContext: MediaDateContext | undefined;
    const createDefinition = (type: string): ModuleDefinition<unknown> => ({
      contextKeys: ["mediaDate"],
      type,
      createElement: () => {
        const element = document.createElement("article");
        element.dataset.type = type;
        return element;
      },
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: (_element, _config, context) => {
        dateContext = context.mediaDate;
      },
      validateConfig: (value) => value,
    });
    const reviewsLoad = vi.fn(async () => createDefinition("reviews"));
    const eventsLoad = vi.fn(async () => createDefinition("events"));
    const navigationDefinition: ComponentDefinition<
      { targetStackId: string },
      "moduleStackNavigation"
    > = {
      contextKeys: ["moduleStackNavigation"],
      type: ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
      createElement: () => {
        const navigation = document.createElement("nav");
        navigation.className = "stage-stack-navigation";
        navigation.append(
          document.createElement("button"),
          document.createElement("button"),
        );
        return navigation;
      },
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: (element, config, context) => {
        const buttons = element.querySelectorAll("button");
        buttons[0]!.onclick = () =>
          context.moduleStackNavigation.select(
            config.targetStackId,
            "reviews-node",
          );
        buttons[1]!.onclick = () =>
          context.moduleStackNavigation.select(
            config.targetStackId,
            "events-node",
          );
      },
      validateConfig: (value) => value as { targetStackId: string },
    };
    const toolbarDefinition: ModuleDefinition<Record<string, never>> = {
      type: TOOLBAR_MODULE_TYPE,
      createElement: () => document.createElement("section"),
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: () => undefined,
      validateConfig: () => ({}),
    };
    const loader = new PlaceableLoader({
      [TOOLBAR_MODULE_TYPE]: { load: async () => toolbarDefinition },
      reviews: {
        load: reviewsLoad,
        navigation: { icon: "reviews", labelKey: "navigation.reviews" },
      },
      events: {
        load: eventsLoad,
        navigation: { icon: "events", labelKey: "navigation.events" },
      },
    });
    const componentLoader = new PlaceableLoader({
      [ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE]: {
        load: async () => navigationDefinition,
      },
    });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader, componentLoader);
    const container = document.createElement("div");
    host.connect();
    setRuntimeStage(runtime, layoutWithStack());

    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("article")?.dataset.type).toBe("reviews");
    });
    const reviews = container.querySelector("article");
    expect(reviewsLoad).toHaveBeenCalledOnce();
    expect(eventsLoad).not.toHaveBeenCalled();

    await vi.waitFor(() => {
      render(runtime.render(), container);
      host.updated();
      expect(container.querySelector(".stage-stack-navigation")).toBeTruthy();
    });
    const navigation = container.querySelector(".stage-stack-navigation");
    expect(navigation?.querySelectorAll("button")).toHaveLength(2);
    dateContext!.select("2026-11-08");
    dateContext!.selectTemporary("camera.front", "2026-11-07", reviews!);
    navigation?.querySelectorAll("button")[1]?.click();
    expect(dateContext!.selectedDate("camera.front")).toBe("2026-11-08");
    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("article")?.dataset.type).toBe("events");
    });
    expect(reviews?.isConnected).toBe(false);
    expect(eventsLoad).toHaveBeenCalledOnce();

    navigation?.querySelectorAll("button")[0]?.click();
    render(runtime.render(), container);
    expect(container.querySelector("article")).toBe(reviews);
    expect(reviewsLoad).toHaveBeenCalledOnce();
    dateContext!.selectTemporary("camera.front", "2026-11-07", reviews!);
    runtime.clearStageSet();
    expect(dateContext!.selectedDate("camera.front")).toBe("2026-11-08");
  });

  it("prepares a module while its visual definition loads and releases after mount", async () => {
    let finishDefinition: (() => void) | undefined;
    const definitionReady = new Promise<void>((resolve) => {
      finishDefinition = resolve;
    });
    const release = vi.fn();
    const prepare = vi.fn(async () => ({ release }));
    const definition: ModuleDefinition<Record<string, string>> = {
      type: "test",
      createElement: () => document.createElement("article"),
      define: () => definitionReady,
      getEntityIds: () => [],
      prepare,
      updateElement: () => undefined,
      validateConfig: (value) => value as Record<string, string>,
    };
    const loader = new PlaceableLoader({
      test: { load: async () => definition },
    });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader);
    const container = document.createElement("div");
    document.body.append(container);
    host.connect();
    setRuntimeStage(runtime, layoutWithModules("only"));

    await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
    expect(container.querySelector("article")).toBeNull();
    finishDefinition?.();
    await vi.waitFor(() => {
      render(runtime.render(), container);
      expect(container.querySelector("article")).not.toBeNull();
    });
    host.updated();

    expect(release).toHaveBeenCalledOnce();
    container.remove();
  });

  it("reports invalid placeables through the toast boundary without inline errors", async () => {
    const showError = vi.fn();
    const definition: ModuleDefinition<unknown> = {
      type: "test",
      createElement: () => document.createElement("article"),
      define: async () => undefined,
      getEntityIds: () => [],
      updateElement: () => undefined,
      validateConfig: () => {
        throw new Error("Internal validation detail");
      },
    };
    const loader = new PlaceableLoader({
      test: { load: async () => definition },
    });
    const host = new RuntimeHost();
    const runtime = new LayoutRuntime(host, loader, loader, showError);
    const container = document.createElement("div");
    host.connect();
    setRuntimeStage(runtime, layoutWithModules("invalid"));

    await vi.waitFor(() => expect(showError).toHaveBeenCalledOnce());
    render(runtime.render(), container);

    expect(showError).toHaveBeenCalledWith(
      "Unable to load this module.",
      "layout-placeable-invalid",
    );
    expect(container.querySelector("[role=alert]")).toBeNull();
    expect(container.querySelector(".module-error")).toBeNull();
    expect(container.textContent).not.toContain("Internal validation detail");
  });
});

function builtInStage(config: ReturnType<typeof normalizeCardConfig>) {
  const stage = createBuiltInStageSet(config).designs[0];
  if (!stage) throw new Error("Expected the built-in stage.");
  return stage;
}

function mobileBuiltInStage(
  config: ReturnType<typeof normalizeCardConfig>,
  client?: Parameters<typeof createBuiltInStageSet>[1],
) {
  const stage = createBuiltInStageSet(config, client).designs.find(({ id }) =>
    id.endsWith(":default-mobile-stage"),
  );
  if (!stage) throw new Error("Expected the built-in mobile stage.");
  return stage;
}

function defaultVariant(design: StageDesignDocument): StageVariant {
  const variant = design.variants.default;
  if (!variant) throw new Error("Expected a default stage variant.");
  return variant;
}

function moduleAt(design: StageDesignDocument, index: number): StageModuleNode {
  const node = defaultVariant(design).root.children[index]?.node;
  if (!node || node.kind !== "module") {
    throw new Error(`Expected module at placement ${index}.`);
  }
  return node;
}

function moduleOfType(
  design: StageDesignDocument,
  moduleType: string,
): StageModuleNode {
  return findModule(defaultVariant(design).root, moduleType);
}

function activityModules(
  design: StageDesignDocument,
): readonly StageModuleNode[] {
  const stack = findStack(
    defaultVariant(design).root,
    DEFAULT_ACTIVITY_STACK_NODE_ID,
  );
  return stageNodes([
    { grid: { column: 1, columnSpan: 1, row: 1, rowSpan: 1 }, node: stack },
  ]).filter((node) => node.kind === "module");
}

function activityModuleOfType(
  design: StageDesignDocument,
  moduleType: string,
): StageModuleNode {
  const module = activityModules(design).find(
    (candidate) => candidate.moduleType === moduleType,
  );
  if (!module) throw new Error(`Expected ${moduleType} activity module.`);
  return module;
}

function reviewModules(
  design: StageDesignDocument,
): readonly StageModuleNode[] {
  return activityModules(design).filter(
    ({ moduleType }) => moduleType === "reviews",
  );
}

function collectModuleTypes(container: StageContainerNode): string[] {
  return stageNodes(container.children)
    .filter((node) => node.kind === "module")
    .map((node) => node.moduleType);
}

function findModule(
  container: StageContainerNode,
  moduleType: string,
): StageModuleNode {
  const node = stageNodes(container.children).find(
    (node) => node.kind === "module" && node.moduleType === moduleType,
  );
  if (!node || node.kind !== "module")
    throw new Error(`Expected ${moduleType} module.`);
  return node;
}

function findStack(
  container: StageContainerNode,
  stackId: string,
): StageStackNode {
  const node = stageNodes(container.children).find(
    (node) => node.kind === "stack" && node.id === stackId,
  );
  if (!node || node.kind !== "stack")
    throw new Error(`Expected ${stackId} stack.`);
  return node;
}

function setRuntimeStage(
  runtime: LayoutRuntime,
  design: StageDesignDocument,
): void {
  runtime.setLayoutProfile(stageLayoutProfile(1024, 768));
  runtime.setStageSet([design], {
    default: [design.id],
    phone: [design.id],
  });
}

function layoutWithModules(...ids: string[]): StageDesignDocument {
  return {
    id: "test-stage",
    name: "Test",
    profiles: ["standard", "mobile"],
    revision: 0,
    schemaVersion: 4,
    stageType: "full",
    variants: {
      default: variantWithNodes(...ids),
      phone: variantWithNodes(...ids),
    },
  };
}

function layoutWithStack(): StageDesignDocument {
  const variant: StageVariant = {
    root: {
      children: [
        {
          grid: { column: 1, columnSpan: 12, row: 1, rowSpan: 1 },
          node: {
            config: {},
            id: "activity-toolbar",
            kind: "module",
            moduleType: TOOLBAR_MODULE_TYPE,
            slots: {
              leading: [
                {
                  componentType: ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
                  config: { targetStackId: "activity-stack" },
                  id: "activity-navigation",
                  kind: "component",
                },
              ],
            },
          },
        },
        {
          grid: { column: 1, columnSpan: 12, row: 2, rowSpan: 1 },
          node: {
            children: [
              {
                config: {},
                id: "reviews-node",
                kind: "module",
                moduleType: "reviews",
              },
              {
                config: {},
                id: "events-node",
                kind: "module",
                moduleType: "events",
              },
            ],
            id: "activity-stack",
            kind: "stack",
          },
        },
      ],
      columns: 12,
      id: "root",
      kind: "container",
      rows: ["content", "fraction"],
    },
  };
  return {
    id: "stack-stage",
    name: "Stack",
    profiles: ["standard", "mobile"],
    revision: 0,
    schemaVersion: 4,
    stageType: "full",
    variants: { default: variant, phone: variant },
  };
}

function stageWithNodes(...ids: string[]) {
  return layoutWithModules(...ids);
}

function variantWithNodes(...ids: string[]): StageVariant {
  return {
    root: {
      children: ids.map((id, index) => ({
        grid: { column: 1, columnSpan: 12, row: index + 1, rowSpan: 1 },
        node: {
          config: { value: id },
          id,
          kind: "module",
          moduleType: "test",
        },
      })),
      columns: 12,
      id: "root",
      kind: "container",
      rows: ids.map(() => "fraction" as const),
    },
  };
}

it("Camera Only keeps optional activity presentations absent until enabled", () => {
  for (const activity_carousel of ["overlay", "none"] as const) {
    const config = normalizeCardConfig({
      type: "custom:camera-optics-card",
      stage_type: "camera_only",
      cameras: [{ entity_id: "camera.front" }],
      camera_only: { activity_carousel },
    });
    const design = builtInStage(config);
    for (const variant of Object.values(design.variants)) {
      const nodes = stageNodes(variant.root.children);
      expect(
        nodes.filter(
          (node) => node.kind === "stack" && node.presentation === "carousel",
        ),
      ).toHaveLength(activity_carousel === "none" ? 0 : 1);
      expect(
        nodes.filter(
          (node) =>
            node.kind === "module" &&
            (node.config as Record<string, unknown>).presentation ===
              "recent-thumbnails",
        ),
      ).toHaveLength(0);
      expect(variant.root.rows).toEqual(["fraction"]);
    }
  }
});

it("Camera Only composes an outside activity stack and independent recent-alert Reviews row", () => {
  const config = normalizeCardConfig({
    type: "custom:camera-optics-card",
    stage_type: "camera_only",
    cameras: [{ entity_id: "camera.front" }],
    camera_only: {
      activity_carousel: "outside",
      recent_alerts: "all",
      recent_alert_highlight: "alerts",
    },
  });
  const design = builtInStage(config);
  for (const variant of Object.values(design.variants)) {
    const nodes = stageNodes(variant.root.children);
    const stack = nodes.find(
      (node) => node.kind === "stack" && node.presentation === "carousel",
    );
    expect(stack).toMatchObject({ carouselPlacement: "outside" });
    const recent = nodes.find(
      (node) =>
        node.kind === "module" &&
        (node.config as Record<string, unknown>).presentation ===
          "recent-thumbnails",
    );
    expect(recent).toMatchObject({
      moduleType: "reviews",
      config: { recentScope: "all", activityThumbnailOutlineMode: "alerts" },
    });
    expect(variant.root.rows).toEqual(["fraction", "content"]);
    expect(variant.root.children.at(-1)?.grid).toMatchObject({
      row: 2,
      rowSpan: 1,
      column: 1,
      columnSpan: variant.root.columns,
    });
  }
  expect(validateStageDesign(design)).toEqual(design);
  const full = builtInStage(
    normalizeCardConfig({ ...config, stage_type: "full" }),
  );
  expect(
    stageNodes(defaultVariant(full).root.children).some(
      (node) =>
        node.kind === "module" &&
        (node.config as Record<string, unknown>).presentation ===
          "recent-thumbnails",
    ),
  ).toBe(false);
});

it("preserves an exterior card-footer placement and rejects unsupported surfaces", () => {
  const design = builtInStage(
    normalizeCardConfig({
      stage_type: "camera_only",
      cameras: [{ entity_id: "camera.front" }],
      camera_only: { recent_alerts: "all" },
    }),
  );
  expect(validateStageDesign(design)).toEqual(design);
  const invalid = structuredClone(design) as unknown as {
    variants: Record<string, { root: { children: { surface?: string }[] } }>;
  };
  Object.values(invalid.variants)[0]!.root.children.at(-1)!.surface =
    "floating";
  expect(() => validateStageDesign(invalid)).toThrow();
});
