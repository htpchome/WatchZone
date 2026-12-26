import { html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { CardConfig } from "../../core/config";
import { stageExteriorStyles } from "../layout-exterior.styles";
import { companionStageStyles } from "../companion-stage.styles";
import phoneRotateIcon from "./phone-rotate.svg";
import type { LocalizeFunction } from "../../core/localization";
import type { LayoutRuntime } from "../layout-runtime";
import type { StageNavigationContext } from "../stage-navigation-context";
import { stageRuntimeStyles } from "../layout-runtime.styles";
import { CLIENT_PROFILE, type ClientProfile } from "../../core/client-profile";
import { cameraPresentationItems } from "../../core/camera-groups";
import { bindCardNavigation } from "../../features/card-navigation";
export { releaseCardNavigation } from "../../features/card-navigation";
import {
  DEFAULT_PREVIEW_STAGE_ID,
  type AvailableStageType,
} from "../../core/stage";
import {
  APP_ID,
  REVIEWS_MODULE_TYPE,
  LATEST_RIBBON_MODULE_TYPE,
  CAMERA_NAVIGATION_MODULE_TYPE,
  CAMERA_SWITCHER_BAR_MODULE_TYPE,
  CAMERA_SOURCE_COMPONENT_TYPE,
  CAMERA_SWITCHER_COMPONENT_TYPE,
  SLIDESHOW_COMPONENT_TYPE,
  CAMERA_MODULE_TYPE,
  CAMERA_PREVIEW_MODULE_TYPE,
  CAMERA_SUMMARY_MODULE_TYPE,
  CAMERA_MINIMAL_MODULE_TYPE,
  RECORDING_EVENTS_MODULE_TYPE,
  EXPORTS_MODULE_TYPE,
  LIGHT_COMPONENT_TYPE,
  PTZ_COMPONENT_TYPE,
  PTZ_PANEL_MODULE_TYPE,
  RECORDING_HOURLY_MODULE_TYPE,
  RECORDING_TIMELINE_MODULE_TYPE,
  RECORDING_DETAILS_MODULE_TYPE,
  TALK_COMPONENT_TYPE,
  TOOLBAR_MODULE_TYPE,
  ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE,
  ACTIVITY_ALERTS_COMPONENT_TYPE,
  ACTIVITY_SLIDESHOW_COMPONENT_TYPE,
  ACTIVITY_FILTER_COMPONENT_TYPE,
  ACTIVITY_CALENDAR_COMPONENT_TYPE,
  PTZ_PANEL_TOGGLE_COMPONENT_TYPE,
  STAGE_NAVIGATION_READY_EVENT,
} from "../../core/constants";
import {
  validateStageDesign,
  type StageComponentNode,
  type StageContainerNode,
  type StageDesignDocument,
  type StageExteriorSurface,
  type StageFlow,
  type StageModuleNode,
  type StagePlacement,
  type StageProfile,
  type StageStackNode,
  type StageVariant,
  type StageVariantName,
} from "../layout";
import summaryStageJson from "./default-summary.json";
import previewStageJson from "./default-preview.json";
import defaultStageJson from "./default.json";
import landscapeStageJson from "./default-landscape.json";
import landscapeExtendedStageJson from "./default-landscape-extended.json";
import defaultMobileStageJson from "./default_mobile.json";
import mobileSwitcherStageJson from "./default_mobile_switcher.json";
import standardCameraStageJson from "./standard_camera.json";
import minimalCameraStageJson from "./minimal_camera.json";

export interface BuiltInStageSet {
  readonly designs: readonly StageDesignDocument[];
  readonly flow: StageFlow;
}

export interface BuiltInStageOption {
  readonly id: string;
  readonly name: string;
  readonly stageType: AvailableStageType;
}

export {
  applyPreferredBlockSize,
  embeddedPreviewPlacement,
  sideBySideCameraColumn,
} from "../layout-composition";

export function renderStageExterior(
  runtime: LayoutRuntime,
  immersive: boolean,
  companion: boolean,
) {
  const root = runtime.activeRoot;
  if (!root)
    return {
      before: html`<style>
        ${stageRuntimeStyles.cssText}
        ${companion ? companionStageStyles.cssText : ""}
      </style>`,
    };
  const render = (surface: StageExteriorSurface) => {
    const children = root.children.filter((child) => child.surface === surface);
    return children.length
      ? html`<div
          class="stage-exterior"
          data-surface=${surface}
          style=${`grid-template-columns:repeat(${root.columns},minmax(0,1fr))`}
        >
          ${repeat(
            children,
            ({ node }) => node.id,
            (child) => runtime.renderPlacement(child, ["content"]),
          )}
        </div>`
      : nothing;
  };
  const header = render("card-header");
  const footer = render("card-footer");
  return {
    before: html`<style>
        ${stageRuntimeStyles.cssText}
        ${companion ? companionStageStyles.cssText : ""}
        ${header !== nothing || footer !== nothing ? stageExteriorStyles.cssText : ""}</style
      >${immersive ? nothing : header}`,
    after: immersive ? nothing : footer,
    dialogHeader: immersive ? header : nothing,
    dialogFooter: immersive ? footer : nothing,
  };
}

export function renderCompanionLayoutToggle(
  landscape: boolean,
  localize: LocalizeFunction,
  toggle: () => void,
) {
  return html`<button
    type="button"
    class="companion-layout-toggle"
    aria-label=${localize("card.landscape_layout")}
    aria-pressed=${landscape ? "true" : "false"}
    @click=${toggle}
  >
    <img src=${phoneRotateIcon} alt="" />
  </button>`;
}

const SUMMARY_STAGE_ID = summaryStageJson.id;
const sourceTemplates = [
  validateStageDesign(defaultStageJson),
  validateStageDesign(landscapeStageJson),
  validateStageDesign(landscapeExtendedStageJson),
  validateStageDesign(defaultMobileStageJson),
  validateStageDesign(mobileSwitcherStageJson),
  validateStageDesign(previewStageJson),
  validateStageDesign(standardCameraStageJson),
  validateStageDesign(minimalCameraStageJson),
  validateStageDesign(summaryStageJson),
] as const;
const namespacedTemplates = sourceTemplates.map(namespaceTemplate);

export function builtInStageOptions(
  stageType: AvailableStageType,
  profile: StageVariantName,
): readonly BuiltInStageOption[] {
  const stageProfile: StageProfile =
    profile === "phone" ? "mobile" : "standard";
  return sourceTemplates
    .filter(
      (template) =>
        template.id !== DEFAULT_PREVIEW_STAGE_ID &&
        template.id !== SUMMARY_STAGE_ID &&
        template.stageType === stageType &&
        template.profiles.includes(stageProfile),
    )
    .map(({ id, name }) => ({ id, name, stageType }));
}

/** Materializes immutable frontend templates with card-scoped runtime input. */
export function createBuiltInStageSet(
  config: CardConfig,
  client: Pick<ClientProfile, "isPhone" | "isCompanionApp"> = CLIENT_PROFILE,
): BuiltInStageSet {
  const designs = namespacedTemplates
    .filter((template) => template.stageType === config.stage_type)
    .map((template) =>
      hydrateTemplate(
        template,
        config,
        client,
        config.reversed_stage_layouts?.some(
          (id) => namespacedId(id) === template.id,
        ) ?? false,
      ),
    );
  const runtimeFlow = (ids: readonly string[]) =>
    (ids.includes(DEFAULT_PREVIEW_STAGE_ID)
      ? [...ids, SUMMARY_STAGE_ID]
      : ids
    ).map(namespacedId);
  return {
    designs,
    flow: {
      default: runtimeFlow(config.stage_flow.default),
      phone: runtimeFlow(config.stage_flow.phone),
    },
  };
}

export function applyBuiltInStageSet(
  runtime: LayoutRuntime,
  config: CardConfig,
  overlaySide: CardConfig["live_media_player_overlay_buttons_position"],
  dashboardCard?: HTMLElement & { preview?: boolean },
): void {
  const { designs, flow } = createBuiltInStageSet(config);
  let summaryCameraIds: readonly string[] | undefined;
  let summaryBackLabel: StageNavigationContext["summaryBackLabel"];
  let summaryOrigin: string | undefined;
  const summaryId = namespacedId(SUMMARY_STAGE_ID);
  runtime.setStageSet(
    designs,
    flow,
    overlaySide,
    config.stage_type === "full"
      ? () => ({
          summaryCameraIds,
          summaryBackLabel,
          returnFromSummary: () =>
            (!!summaryOrigin && runtime.showStage(summaryOrigin)) ||
            runtime.stageNavigation?.openPreview() === true,
          openSummary: (cameraIds) => {
            summaryCameraIds = cameraIds;
            summaryBackLabel = runtime.stageNavigation?.previewActive
              ? "preview.title"
              : "summary.back_to_camera";
            summaryOrigin = runtime.activeStageId;
            return runtime.showStage(summaryId);
          },
        })
      : undefined,
  );
  if (dashboardCard) bindCardNavigation(dashboardCard, runtime);
  if (!dashboardCard?.preview && runtime.stageNavigation?.previewAvailable)
    dashboardCard?.dispatchEvent(
      new Event(STAGE_NAVIGATION_READY_EVENT, {
        bubbles: true,
        composed: true,
      }),
    );
}

function namespaceTemplate(template: StageDesignDocument): StageDesignDocument {
  return {
    ...template,
    id: namespacedId(template.id),
    variants: mapVariants(template, (variant) => ({
      root: {
        ...variant.root,
        children: variant.root.children
          .map(namespacePlacement)
          .sort(comparePlacementOrder),
        id: namespacedId(variant.root.id),
      },
    })),
  };
}

function namespacePlacement(placement: StagePlacement): StagePlacement {
  return {
    ...placement,
    node:
      placement.node.kind === "container"
        ? {
            ...placement.node,
            children: placement.node.children.map(namespacePlacement),
            id: namespacedId(placement.node.id),
          }
        : placement.node.kind === "stack"
          ? {
              ...placement.node,
              children: placement.node.children.map(namespaceStackChild),
              ...(placement.node.targetModuleId
                ? {
                    targetModuleId: namespacedId(placement.node.targetModuleId),
                  }
                : {}),
              id: namespacedId(placement.node.id),
            }
          : namespaceModule(placement.node),
  };
}

function namespaceStackChild(
  node: StageModuleNode | StageStackNode,
): StageModuleNode | StageStackNode {
  return node.kind === "module"
    ? namespaceModule(node)
    : {
        ...node,
        id: namespacedId(node.id),
        children: node.children.map(namespaceStackChild),
        ...(node.targetModuleId
          ? { targetModuleId: namespacedId(node.targetModuleId) }
          : {}),
      };
}

function namespaceModule(node: StageModuleNode): StageModuleNode {
  return {
    ...node,
    config: namespaceModuleConfig(node),
    id: namespacedId(node.id),
    ...(node.slots
      ? {
          slots: Object.fromEntries(
            Object.entries(node.slots).map(([name, nodes]) => [
              name,
              nodes?.map((component) => ({
                ...component,
                config: namespaceComponentConfig(component),
                id: namespacedId(component.id),
              })),
            ]),
          ),
        }
      : {}),
  };
}

function hydrateTemplate(
  template: StageDesignDocument,
  config: CardConfig,
  client: Pick<ClientProfile, "isPhone" | "isCompanionApp">,
  reverse: boolean,
): StageDesignDocument {
  return {
    ...template,
    variants: mapVariants(template, (variant, name) => {
      const layout =
        template.stageType === "full" &&
        template.profiles.length === 1 &&
        template.profiles.includes("mobile") &&
        name === "default" &&
        !(client.isPhone && client.isCompanionApp)
          ? mobileTalkInToolbar(variant)
          : variant;
      return {
        root: {
          ...layout.root,
          rows:
            config.cameras.length === 0
              ? layout.root.rows.slice(0, 2)
              : layout.root.rows,
          children: (reverse && name === "default"
            ? layout.root.children
                .map((placement) => ({
                  ...placement,
                  grid: {
                    ...placement.grid,
                    column:
                      layout.root.columns +
                      2 -
                      placement.grid.column -
                      placement.grid.columnSpan,
                  },
                }))
                .sort(comparePlacementOrder)
            : layout.root.children
          ).flatMap((placement) => {
            const node = hydratePlacementNode(placement.node, config);
            if (
              node?.kind === "module" &&
              node.moduleType === LATEST_RIBBON_MODULE_TYPE
            )
              return [
                {
                  ...placement,
                  node,
                  surface:
                    config.latest_ribbon_position === "above"
                      ? "card-header"
                      : "card-footer",
                },
              ];
            return node ? [{ ...placement, node }] : [];
          }),
        },
      };
    }),
  };
}

function comparePlacementOrder(
  left: StagePlacement,
  right: StagePlacement,
): number {
  return left.grid.row - right.grid.row || left.grid.column - right.grid.column;
}

/** Only Companion phones retain Talk over the two-column mobile camera. */
function mobileTalkInToolbar(variant: StageVariant): StageVariant {
  let talk: StageComponentNode | undefined;
  const remove = (placement: StagePlacement): StagePlacement => {
    const node = placement.node;
    if (node.kind === "container")
      return {
        ...placement,
        node: { ...node, children: node.children.map(remove) },
      };
    if (node.kind !== "module" || node.moduleType !== CAMERA_MODULE_TYPE)
      return placement;
    talk = node.slots?.controls?.find(
      ({ componentType }) => componentType === TALK_COMPONENT_TYPE,
    );
    return {
      ...placement,
      node: {
        ...node,
        slots: {
          ...node.slots,
          controls: node.slots?.controls?.filter(
            ({ componentType }) => componentType !== TALK_COMPONENT_TYPE,
          ),
        },
      },
    };
  };
  const children = variant.root.children.map(remove);
  const add = (placement: StagePlacement): StagePlacement => {
    const node = placement.node;
    if (node.kind === "container")
      return {
        ...placement,
        node: { ...node, children: node.children.map(add) },
      };
    if (
      node.kind !== "module" ||
      node.moduleType !== TOOLBAR_MODULE_TYPE ||
      !talk
    )
      return placement;
    const component = { ...talk };
    delete component.controlRegion;
    return {
      ...placement,
      node: {
        ...node,
        slots: {
          ...node.slots,
          center: [
            ...(node.slots?.center ?? []),
            { ...component, config: { presentation: "standard" } },
          ],
        },
      },
    };
  };
  return { ...variant, root: { ...variant.root, children: children.map(add) } };
}

function hydratePlacementNode(
  node: StageContainerNode | StageModuleNode | StageStackNode,
  config: CardConfig,
): StageContainerNode | StageModuleNode | StageStackNode | undefined {
  if (node.kind === "container") {
    const children = node.children.flatMap((placement) => {
      const hydrated = hydratePlacementNode(placement.node, config);
      return hydrated ? [{ ...placement, node: hydrated }] : [];
    });
    return children.length ? { ...node, children } : undefined;
  }
  if (node.kind === "module") return hydrateModule(node, config);
  const carouselPlacement =
    node.presentation === "carousel" && config.stage_type === "camera_only"
      ? config.camera_only_carousel
      : undefined;
  if (carouselPlacement === "none") return undefined;
  const children = node.children.flatMap((child) => {
    const hydrated = hydratePlacementNode(child, config);
    return hydrated && hydrated.kind !== "container" ? [hydrated] : [];
  });
  return children.length
    ? {
        ...node,
        ...(carouselPlacement ? { carouselPlacement } : {}),
        children,
      }
    : undefined;
}

function hydrateModule(
  node: StageModuleNode,
  config: CardConfig,
): StageModuleNode | undefined {
  if (node.moduleType === LATEST_RIBBON_MODULE_TYPE) {
    if (!config.cameras.length || config.latest_ribbon_position === "none")
      return undefined;
    return {
      ...node,
      config: {
        ...(node.config as object),
        historyDays: config.event_history_days,
        classification: config.review_display,
        size: config.latest_ribbon_size,
        data: config.latest_ribbon_data,
        boundingBoxes: config.latest_ribbon_bounding_boxes,
        hoverPreviewEnabled: config.view_timelapse_on_thumbnail_hover,
        roundedCorners: config.event_rounded_corners,
      },
    };
  }
  if (node.moduleType === TOOLBAR_MODULE_TYPE) {
    if (config.cameras.length === 0) return undefined;
    return {
      ...node,
      slots: hydrateSlots(node, (component) =>
        hydrateCameraComponent(component, config),
      ),
    };
  }
  if (
    node.moduleType === CAMERA_NAVIGATION_MODULE_TYPE ||
    node.moduleType === CAMERA_SWITCHER_BAR_MODULE_TYPE
  ) {
    if (config.cameras.length === 0) return undefined;
    const moduleConfig =
      typeof node.config === "object" && node.config !== null
        ? node.config
        : {};
    return {
      ...node,
      config: {
        ...moduleConfig,
        roundedCorners: config.camera_bar_rounded_corners,
        shadows: config.camera_bar_shadows,
      },
    };
  }
  if (
    node.moduleType === RECORDING_EVENTS_MODULE_TYPE ||
    node.moduleType === REVIEWS_MODULE_TYPE ||
    [
      RECORDING_HOURLY_MODULE_TYPE,
      RECORDING_TIMELINE_MODULE_TYPE,
      RECORDING_DETAILS_MODULE_TYPE,
    ].includes(node.moduleType) ||
    node.moduleType === EXPORTS_MODULE_TYPE
  ) {
    if (config.cameras.length === 0) return undefined;
    const moduleConfig =
      typeof node.config === "object" && node.config !== null
        ? node.config
        : {};
    return {
      ...node,
      config: {
        ...moduleConfig,
        roundedCorners: config.event_rounded_corners,
        shadows: config.event_shadows,
        ...(![
          RECORDING_HOURLY_MODULE_TYPE,
          RECORDING_TIMELINE_MODULE_TYPE,
          RECORDING_DETAILS_MODULE_TYPE,
        ].includes(node.moduleType) && node.moduleType !== EXPORTS_MODULE_TYPE
          ? { historyDays: config.event_history_days }
          : {}),
        ...(node.moduleType === REVIEWS_MODULE_TYPE
          ? {
              classification: config.review_display,
              displayEventTypeBadges: config.display_event_type_badges,
              displayObjectBadges: config.display_object_badges,
              displayZone: config.display_zone,
            }
          : {}),
        ...(node.moduleType === REVIEWS_MODULE_TYPE ||
        node.moduleType === EXPORTS_MODULE_TYPE
          ? {
              hoverPreviewEnabled: config.view_timelapse_on_thumbnail_hover,
            }
          : {}),
        ...(node.moduleType === REVIEWS_MODULE_TYPE
          ? {
              activityThumbnailOutlineMode:
                config.alert_detection_thumbnail_outline,
            }
          : {}),
      },
    };
  }
  if (node.moduleType === PTZ_PANEL_MODULE_TYPE) {
    const cameras = configuredPtzCameras(config);
    if (cameras.length === 0) return undefined;
    const moduleConfig =
      typeof node.config === "object" && node.config !== null
        ? node.config
        : {};
    return {
      ...node,
      config: {
        ...moduleConfig,
        cameraEntityIds: cameras.map(({ entityId }) => entityId),
      },
      slots: hydrateSlots(node, (component) =>
        component.componentType === PTZ_COMPONENT_TYPE
          ? {
              ...component,
              config: { cameras, initialState: "open", presentation: "panel" },
            }
          : component,
      ),
    };
  }
  if (node.moduleType === CAMERA_SUMMARY_MODULE_TYPE) {
    return {
      ...node,
      config: {
        cameras: config.cameras.map(({ entity_id, title }) => ({
          entityId: entity_id,
          title,
        })),
      },
    };
  }
  if (node.moduleType === CAMERA_PREVIEW_MODULE_TYPE) {
    if (
      !config.cameras.length &&
      (node.config as { presentation?: string } | undefined)?.presentation ===
        "embedded"
    )
      return undefined;
    return {
      ...node,
      config: {
        ...(node.config as object),
        cameras: config.cameras,
        preview_page: config.preview_page,
        alert_detection_highlight: config.alert_detection_highlight,
        alert_detection_takeover: config.alert_detection_takeover,
        start_alert_takeover_on: config.start_alert_takeover_on,
        mobile_data_saving: config.mobile_data_saving,
        preview_camera_rounded_corners: config.preview_camera_rounded_corners,
        preview_camera_shadows: config.preview_camera_shadows,
      },
    };
  }
  if (node.moduleType === CAMERA_MINIMAL_MODULE_TYPE) {
    const first = cameraPresentationItems(config.cameras)[0]?.cameras[0];
    if (!first) return undefined;
    return {
      ...node,
      config: {
        camera: {
          connection: first.connection,
          entityId: first.entity_id,
          activitySensors: first.activity_sensors,
          homeAssistantElements: first.home_assistant_elements,
          frigateFallback: first.frigate_fallback,
          frigateStream: first.frigate_stream,
          lowLatencyHls: first.low_latency_hls,
          startUnmutedPcTablet: first.start_live_unmuted_pc_tablet,
          startUnmutedPhone: first.start_live_unmuted_phone,
          title: first.title,
        },
        doubleTapAction: config.double_tap_action,
        activityHighlightMode: config.alert_detection_highlight,
        holdAction: config.hold_action,
        menuPosition: config.minimal_camera_menu_position,
        liveMode: config.minimal_camera_live,
        snapshotInterval: config.minimal_camera_snapshot_interval,
        showFullscreenButton: config.minimal_camera_show_fullscreen_button,
        showMuteButton: config.minimal_camera_show_mute_button,
        showPictureInPictureButton: config.minimal_camera_show_pip_button,
        showSourceLabel: config.minimal_camera_show_source_label,
        showSnapshotButton: config.minimal_camera_show_snapshot_button,
        tapAction: config.tap_action,
      },
    };
  }
  if (node.moduleType !== CAMERA_MODULE_TYPE) return node;
  if (config.cameras.length === 0) return undefined;
  return {
    ...node,
    config: {
      ...(node.config as object),
      cameras: config.cameras.map((camera) => ({
        connection: camera.connection,
        entityId: camera.entity_id,
        activitySensors: camera.activity_sensors,
        homeAssistantElements: camera.home_assistant_elements,
        frigateFallback: camera.frigate_fallback,
        frigateStream: camera.frigate_stream,
        lowLatencyHls: camera.low_latency_hls,
        startUnmutedPcTablet: camera.start_live_unmuted_pc_tablet,
        startUnmutedPhone: camera.start_live_unmuted_phone,
        title: camera.title,
      })),
      groups: cameraPresentationItems(config.cameras).flatMap((item) =>
        item.cameras.length === 2
          ? [
              {
                id: item.id,
                label: item.label,
                layout: item.layout,
                mainEntityId: item.cameras[0].entity_id,
                secondaryEntityId: item.cameras[1].entity_id,
              },
            ]
          : [],
      ),
      alertTakeoverMode: config.alert_detection_takeover,
      activityHighlightMode: config.alert_detection_highlight,
      retentionPreference: config.mobile_data_saving
        ? "reduced_bandwidth"
        : "automatic",
      roundedCorners: config.camera_rounded_corners,
      overlayButtonsPosition: config.live_media_player_overlay_buttons_position,
      shadowStyle: config.camera_shadows ? "medium" : "none",
      transition: config.slide_transition,
      slideAdvanceSeconds: config.slide_advance_time,
      snapshotInterval: config.live_snapshot_interval,
      startAlertTakeoverOn: config.start_alert_takeover_on,
    },
    slots: hydrateSlots(node, (component) =>
      hydrateCameraComponent(component, config),
    ),
  };
}

function namespaceModuleConfig(node: StageModuleNode): unknown {
  if (
    node.moduleType !== CAMERA_NAVIGATION_MODULE_TYPE &&
    node.moduleType !== CAMERA_PREVIEW_MODULE_TYPE &&
    node.moduleType !== RECORDING_EVENTS_MODULE_TYPE &&
    node.moduleType !== REVIEWS_MODULE_TYPE &&
    node.moduleType !== LATEST_RIBBON_MODULE_TYPE &&
    ![
      RECORDING_HOURLY_MODULE_TYPE,
      RECORDING_TIMELINE_MODULE_TYPE,
      RECORDING_DETAILS_MODULE_TYPE,
    ].includes(node.moduleType) &&
    node.moduleType !== EXPORTS_MODULE_TYPE &&
    node.moduleType !== PTZ_PANEL_MODULE_TYPE
  )
    return node.config;
  if (typeof node.config !== "object" || node.config === null)
    return node.config;
  const targetModuleId = (node.config as Record<string, unknown>)
    .targetModuleId;
  return typeof targetModuleId === "string"
    ? { ...node.config, targetModuleId: namespacedId(targetModuleId) }
    : node.config;
}

function namespaceComponentConfig(node: StageComponentNode): unknown {
  if (typeof node.config !== "object" || node.config === null)
    return node.config;
  const source = node.config as Record<string, unknown>;
  if (
    node.componentType === CAMERA_SWITCHER_COMPONENT_TYPE ||
    node.componentType === CAMERA_SOURCE_COMPONENT_TYPE ||
    node.componentType === SLIDESHOW_COMPONENT_TYPE ||
    node.componentType === ACTIVITY_SLIDESHOW_COMPONENT_TYPE ||
    node.componentType === ACTIVITY_ALERTS_COMPONENT_TYPE
  ) {
    return typeof source.targetModuleId === "string"
      ? {
          ...node.config,
          targetModuleId: namespacedId(source.targetModuleId),
        }
      : node.config;
  }
  if (
    node.componentType === ACTIVITY_STACK_NAVIGATION_COMPONENT_TYPE ||
    node.componentType === ACTIVITY_FILTER_COMPONENT_TYPE ||
    node.componentType === ACTIVITY_CALENDAR_COMPONENT_TYPE
  ) {
    return typeof source.targetStackId === "string"
      ? { ...node.config, targetStackId: namespacedId(source.targetStackId) }
      : node.config;
  }
  if (node.componentType === PTZ_PANEL_TOGGLE_COMPONENT_TYPE) {
    return typeof source.targetPresentationId === "string"
      ? {
          ...node.config,
          targetPresentationId: namespacedId(source.targetPresentationId),
        }
      : node.config;
  }
  return node.config;
}

function hydrateCameraComponent(
  node: StageComponentNode,
  config: CardConfig,
): StageComponentNode | undefined {
  if (node.componentType === PTZ_PANEL_TOGGLE_COMPONENT_TYPE) {
    return configuredPtzCameras(config).length > 0 ? node : undefined;
  }
  if (node.componentType === CAMERA_SWITCHER_COMPONENT_TYPE) {
    return config.camera_switcher_overlay &&
      (config.stage_type === "full" || config.cameras.length > 1)
      ? {
          ...node,
          config: {
            ...(node.config as object),
            style: config.camera_switcher_style,
          },
        }
      : undefined;
  }
  if (node.componentType === SLIDESHOW_COMPONENT_TYPE) {
    return config.cameras.length > 1 ? node : undefined;
  }
  if (node.componentType === TALK_COMPONENT_TYPE) {
    const secondaryIds = groupedSecondaryIds(config);
    const cameras = config.cameras
      .filter(
        ({ entity_id: entityId, two_way_talk_enabled: enabled }) =>
          enabled && !secondaryIds.has(entityId),
      )
      .map(({ connection, entity_id: entityId, title: label }) => ({
        connection,
        entityId,
        ...(label ? { label } : {}),
      }));
    return cameras.length
      ? {
          ...node,
          config: { cameras, presentation: controlPresentation(node.config) },
        }
      : undefined;
  }
  if (node.componentType === PTZ_COMPONENT_TYPE) {
    if (config.ptz_overlay_control === "none") return undefined;
    const cameras = configuredPtzCameras(config);
    return cameras.length
      ? {
          ...node,
          config: {
            cameras,
            initialState: "closed",
            drawerSide: config.live_media_player_overlay_buttons_position,
            presentation:
              config.ptz_overlay_control === "side_drawer"
                ? "drawer"
                : "overlay",
          },
        }
      : undefined;
  }
  if (node.componentType === LIGHT_COMPONENT_TYPE) {
    const cameras = config.cameras
      .filter(({ lights }) => lights.length > 0)
      .map(({ entity_id: cameraEntityId, lights }) => ({
        cameraEntityId,
        lights: lights.map(({ entity_id: entityId, icon }) => ({
          entityId,
          ...(icon ? { icon } : {}),
        })),
      }));
    return cameras.length
      ? {
          ...node,
          config: { cameras, presentation: controlPresentation(node.config) },
        }
      : undefined;
  }
  return node;
}

function controlPresentation(config: unknown): "overlay" | "standard" {
  return typeof config === "object" &&
    config !== null &&
    (config as Record<string, unknown>).presentation === "overlay"
    ? "overlay"
    : "standard";
}

function configuredPtzCameras(config: CardConfig) {
  const secondaryIds = groupedSecondaryIds(config);
  return config.cameras
    .filter(
      ({ entity_id: entityId, ptz_enabled: enabled }) =>
        enabled && !secondaryIds.has(entityId),
    )
    .map(
      ({
        connection: provider,
        entity_id: entityId,
        ptz_entity: controlEntityId,
        ptz_optical_zoom: opticalZoom,
        ptz_rotation: rotation,
      }) => ({
        entityId,
        provider,
        ...(provider === "home_assistant" && controlEntityId
          ? { controlEntityId }
          : {}),
        rotation,
        ...(opticalZoom ? { opticalZoom } : {}),
      }),
    );
}

function hydrateSlots(
  node: StageModuleNode,
  hydrate: (component: StageComponentNode) => StageComponentNode | undefined,
) {
  return Object.fromEntries(
    Object.entries(node.slots ?? {}).flatMap(([name, components]) => {
      const hydrated = (components ?? []).flatMap((component) => {
        const result = hydrate(component);
        return result ? [result] : [];
      });
      return hydrated.length ? [[name, hydrated]] : [];
    }),
  );
}

function groupedSecondaryIds(config: CardConfig): ReadonlySet<string> {
  return new Set(
    config.cameras.flatMap(({ additional_camera: group }) =>
      group ? [group.entity_id] : [],
    ),
  );
}

function mapVariants(
  design: StageDesignDocument,
  transform: (variant: StageVariant, name: StageVariantName) => StageVariant,
): StageDesignDocument["variants"] {
  const variants: Partial<Record<StageVariantName, StageVariant>> = {};
  for (const name of ["default", "phone"] as const) {
    const variant = design.variants[name];
    if (variant) variants[name] = transform(variant, name);
  }
  return variants;
}

function namespacedId(id: string): string {
  return `${APP_ID}:${id}`;
}
