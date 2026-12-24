import { html, LitElement, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  cardConfigSignature,
  createDefaultCameraConfig,
  hasExplicitConfigKey,
  normalizeCameraTitle,
  PTZ_CONTROL_ROTATIONS,
  normalizeCardConfig,
  normalizeCardTitle,
  sanitizeCameraTitleInput,
  type AdditionalCameraLayout,
  type ActivityClassificationMode,
  type AlertTakeoverMode,
  type CameraConfig,
  type CardConfig,
  type FrigateFallbackTransport,
  type LiveConnectionType,
  type MinimalCameraMenuPosition,
  type PreviewPageConfig,
  type PtzOverlayControl,
  type RecordedMediaPlayerType,
  type SlideAdvanceSeconds,
  type SlideTransition,
} from "../core/config";
import {
  cameraPresentationItems,
  nextCameraGroupTitle,
} from "../core/camera-groups";
import {
  CAMERA_ELEMENTS_EDITOR_TAG,
  CAMERA_ELEMENTS_CHANGE_EVENT,
  ACCORDION_ITEM_TAG,
  ACCORDION_TAG,
  ACCORDION_TOGGLE_EVENT,
  CARD_TYPE,
  EDITOR_PREVIEW_DRAFT_EVENT,
  EDITOR_TAG,
  EDITOR_TEXT_PREVIEW_DELAY_MS,
  MAX_CARD_TITLE_LENGTH,
  MAX_CAMERA_TITLE_LENGTH,
  MAX_CAMERAS,
  MAX_EVENT_HISTORY_DAYS,
  MAX_LIGHTS_PER_CAMERA,
  MIN_EVENT_HISTORY_DAYS,
  SORTABLE_REORDER_EVENT,
  TOAST_REGION_TAG,
} from "../core/constants";
import {
  createHomeAssistantApi,
  isHomeAssistant,
  type HomeAssistant,
} from "../core/home-assistant";
import { LocalizationController } from "../core/localization";
import { sanitizePlainTextInput } from "../core/plain-text";
import { ThemeProfileController } from "../core/theme-profile";
import { toYamlCardConfig, type YamlCardConfig } from "../core/yaml-config";
import { defaultStageFlow, isReversibleStageLayout } from "../core/stage";
import { themeTokens } from "../styles/theme-tokens";
import { ToastManager } from "../ui/toast/manager";
import { renderIcon } from "../ui/icons";
import { controlTooltipStyles } from "../ui/tooltip.styles";
import type { SegmentedControlValueDetail } from "../ui/segmented-control";
import type { SortableReorderDetail } from "../ui/sortable-list";
import type { AccordionItem, AccordionToggleDetail } from "../ui/accordion";
import "../ui/accordion";
import "../ui/segmented-control";
import {
  type DirtyStateContext,
  requestDirtyStateContext,
  seedDirtyState,
  updateDirtyState,
} from "./dirty-state";
import { HomeAssistantEditorBridge } from "./home-assistant-editor-bridge";
import type { PreviewGroupsEditorController } from "./preview-groups.controller";
import type { CameraCapabilityController } from "./camera-capability.controller";
import {
  additionalCameraSelectionIssue,
  canCommitCameraDraft,
  createGroupedSecondaryCamera,
} from "./camera-draft-policy";
import type { renderCameraSettings } from "./camera-settings-section";
import type { OptionalInteractionName } from "./interaction-settings-section";
import { cardEditorStyles } from "./camera-optics-card-editor.styles";
import { booleanControlValueChanged } from "./boolean-control";
import { booleanControlStyles } from "./boolean-control.styles";

interface InputElement extends HTMLElement {
  value: string;
}

function isActivityClassificationMode(
  value: string,
): value is ActivityClassificationMode {
  return (
    value === "off" ||
    value === "alerts" ||
    value === "detections" ||
    value === "both"
  );
}

interface PreviewDraftDetail {
  readonly baselineSignature: string;
  readonly config: CardConfig | null;
}

interface ValueChangedEvent extends Event {
  readonly detail: { readonly key?: string; readonly value?: unknown };
}

interface SelectorElement extends HTMLElement {
  hass?: HomeAssistant;
}

interface LocalizingHomeAssistant extends HomeAssistant {
  localize(key: string, ...args: unknown[]): string;
}

type EditorSectionKey =
  | "camera"
  | "camera-only-configuration"
  | "general"
  | "interactions"
  | "layout"
  | "live-media-player"
  | "mobile-and-touch"
  | "minimal-camera-configuration"
  | "preview-page"
  | "recorded-media-player"
  | "reviews"
  | "stage-management";

const CAMERA_SELECTOR = {
  entity: { filter: { domain: "camera" } },
} as const;
const LIGHT_SELECTOR = {
  entity: { filter: { domain: "light" } },
} as const;
const ICON_SELECTOR = { icon: {} } as const;
const BOOLEAN_SELECTOR = { boolean: {} } as const;
const OPEN_LIVE_VIEW_LOCALIZATION_KEY =
  "ui.panel.lovelace.editor.action-editor.actions.open-live-view";
const DEFAULT_LIGHT_ICON = "mdi:lightbulb";

const accordionTag = unsafeStatic(ACCORDION_TAG);
const accordionItemTag = unsafeStatic(ACCORDION_ITEM_TAG);
const toastRegionTag = unsafeStatic(TOAST_REGION_TAG);
const EDITOR_STATUS_KEY = "draft";

void import("../ui/sortable-list");
void import("./general-settings-info");

type CameraBooleanConfigFlag = Exclude<
  keyof CameraConfig,
  | "home_assistant_elements"
  | "additional_camera"
  | "connection"
  | "entity_id"
  | "frigate_fallback"
  | "frigate_stream"
  | "group_name"
  | "lights"
  | "ptz_rotation"
  | "title"
>;

export class CardEditor extends LitElement {
  private readonly _haEditor = new HomeAssistantEditorBridge<YamlCardConfig>(
    this,
    (config) =>
      typeof config === "object" &&
      config !== null &&
      "type" in config &&
      config.type === CARD_TYPE,
  );
  private _baseline?: CardConfig;
  private _baselineSignature = "";
  private _config?: CardConfig;
  private _configSignature = "";
  private _cameraBaseline?: CameraConfig;
  private _elementsSecondLens = false;
  private _elementsLoaded = false;
  private _elementsLoading = false;
  private _elementsDraftValid = true;
  private _cameraDraft?: CameraConfig;
  private _secondaryCameraBaseline?: CameraConfig;
  private _secondaryCameraDraft?: CameraConfig;
  private _secondaryCameraTitleInput = "";
  private _cameraGroupNameInput = "";
  private _cameraTitleInput = "";
  private _openSection?: EditorSectionKey;
  private _sectionKeys = new Map<string, EditorSectionKey>();
  private _pendingSections = new Set<EditorSectionKey>();
  private _addingLight = false;
  private _addingAdditionalCamera = false;
  private _additionalCameraLayout: AdditionalCameraLayout = "side_by_side";
  private _pendingLightEntityId = "";
  private _pendingLightIcon = DEFAULT_LIGHT_ICON;
  private _pendingRemoveCameraIndex?: number;
  private _editingCameraIndex?: number;
  private _cameraDialogInitialOpen = "camera";
  private _cameraDialogs?: typeof import("./camera-dialog");
  private _cameraDialogsLoad?: Promise<void>;
  private _dirtyContext?: DirtyStateContext<YamlCardConfig>;
  private _dirtySeeded = false;
  private _hass?: HomeAssistant;
  private _interactionHass?: HomeAssistant;
  private _interactionHassSource?: HomeAssistant;
  private _visibleOptionalInteractions = new Set<OptionalInteractionName>();
  private _baselineOptionalInteractions = new Set<OptionalInteractionName>();
  private _choosingOptionalInteraction = false;
  private _previewTimer?: ReturnType<typeof setTimeout>;
  private _lastDispatchedConfigSignature = "";
  private _draftStatusChanged?: boolean;
  private readonly _toasts = new ToastManager(this);
  private _previewGroups?: PreviewGroupsEditorController;
  private _previewGroupsLoad?: Promise<void>;
  private _previewGroupsLoadFailed = false;
  private _capabilities?: CameraCapabilityController;
  private _cameraSettingsView?: typeof renderCameraSettings;
  private _capabilitiesLoad?: Promise<CameraCapabilityController>;
  private readonly _localization = new LocalizationController(this, () => {
    this._draftStatusChanged = undefined;
    this._syncDraftStatus();
  });
  private readonly _themeProfile = new ThemeProfileController(this);

  public set hass(value: unknown) {
    if (!isHomeAssistant(value)) {
      return;
    }
    const previous = this._hass;
    const connectionChanged = previous?.connection !== value.connection;
    this._hass = value;
    if (connectionChanged && this._openSection === "camera")
      this._loadCameraSettings();
    this._themeProfile.setHomeAssistant(value);
    this._syncPreviewGroups();
    this._localization.setLanguage(value.locale?.language ?? value.language);
    const selectors = this.renderRoot?.querySelectorAll("ha-selector") as
      NodeListOf<SelectorElement> | undefined;
    if (selectors?.length) {
      for (const selector of selectors) {
        selector.hass = value;
      }
    }
    if (
      !previous ||
      (this._openSection === "camera" &&
        this._config?.cameras.some(
          ({ entity_id }) =>
            Boolean(previous.states[entity_id]) !==
            Boolean(value.states[entity_id]),
        ))
    ) {
      this.requestUpdate();
    }
  }

  public setConfig(value: unknown): void {
    const config = normalizeCardConfig(value);
    if (!this._baseline) {
      const source = value as Record<string, unknown>;
      this._visibleOptionalInteractions = new Set(
        (["hold_action", "double_tap_action"] as const).filter((name) =>
          hasExplicitConfigKey(source, name),
        ),
      );
      this._baselineOptionalInteractions = new Set(
        this._visibleOptionalInteractions,
      );
    }
    const signature = cardConfigSignature(config);

    if (!this._baseline) {
      this._baseline = config;
      this._baselineSignature = signature;
      this._config = config;
      this._configSignature = signature;
      this._syncDraftStatus();
      this._seedDirtyState();
      this.requestUpdate();
      return;
    }

    if (signature === this._configSignature) return;

    this._config = config;
    this._configSignature = signature;
    this._syncDraftStatus();
    this.requestUpdate();
  }

  public connectedCallback(): void {
    super.connectedCallback();
    if (this._openSection === "camera") this._loadCameraSettings();
    this._syncDraftStatus();
    requestDirtyStateContext<YamlCardConfig>(this, (context) => {
      this._dirtyContext = context;
      this._seedDirtyState();
    });
    document.addEventListener("click", this._handleDocumentClick, true);
    this.addEventListener(
      SORTABLE_REORDER_EVENT,
      this._handleCameraReorder as EventListener,
    );
    this.addEventListener(
      ACCORDION_TOGGLE_EVENT,
      this._handleSectionToggle as EventListener,
    );
  }

  public disconnectedCallback(): void {
    document.removeEventListener("click", this._handleDocumentClick, true);
    this.removeEventListener(
      SORTABLE_REORDER_EVENT,
      this._handleCameraReorder as EventListener,
    );
    this.removeEventListener(
      ACCORDION_TOGGLE_EVENT,
      this._handleSectionToggle as EventListener,
    );
    this._dirtyContext = undefined;
    this._dirtySeeded = false;
    this._draftStatusChanged = undefined;
    if (this._previewTimer) {
      clearTimeout(this._previewTimer);
      this._previewTimer = undefined;
    }
    this._publishPreview(null);
    super.disconnectedCallback();
  }

  protected updated(): void {
    this._syncPreviewGroups();
    this._haEditor.syncNestedDialogScrim(
      Boolean(
        this._cameraDialogs &&
        (this._cameraDraft || this._pendingRemoveCameraIndex !== undefined),
      ),
    );
    const cameraDialog = this.renderRoot.querySelector<HTMLDialogElement>(
      ".camera-editor-dialog",
    );
    if (cameraDialog) {
      if (
        this._cameraDraft &&
        !cameraDialog.open &&
        !this._haEditor.nestedDialogSuspended
      )
        cameraDialog.showModal();
      else if (!this._cameraDraft && cameraDialog.open) cameraDialog.close();
    }
    const removeDialog = this.renderRoot.querySelector<HTMLDialogElement>(
      ".remove-camera-dialog",
    );
    if (removeDialog) {
      if (this._pendingRemoveCameraIndex !== undefined && !removeDialog.open) {
        removeDialog.showModal();
      } else if (
        this._pendingRemoveCameraIndex === undefined &&
        removeDialog.open
      ) {
        removeDialog.close();
      }
    }
    for (const item of this.renderRoot.querySelectorAll<AccordionItem>(
      "[data-s]>*",
    )) {
      item.toggleAttribute(
        "pending",
        this._pendingSections.has(item.itemKey as EditorSectionKey),
      );
    }
  }

  protected render() {
    const minimal = this._config?.stage_type === "minimal_camera_only";
    const commonSettings = {
      config: this._config,
      hass: this._hass,
      localize: this._localization.localize,
      onChange: this._handleConfigChange,
    };
    return staticHtml`
      <${toastRegionTag}
        class="editor-status"
        mode="inline"
        .notices=${this._toasts.notices}
      ></${toastRegionTag}>
      <${accordionTag} data-s>
        <${accordionItemTag}
          heading=${this._t("editor.camera_settings")}
          item-key="camera"
          .icon=${"camera"}
        >
          ${this._renderSection("camera", () =>
            this._cameraSettingsView?.({
              cameraDisplayName: (camera) => this._cameraDisplayName(camera),
              cameraName: (entityId) => this._cameraName(entityId),
              cameraSummary: (camera) => this._cameraSummary(camera),
              config: this._config,
              entities: this._hass?.states,
              frigateIds: this._capabilities?.frigateCameras?.filter(
                (id) => this._hass?.states[id],
              ),
              language: this._hass?.locale?.language ?? this._hass?.language,
              frigateProgress: this._capabilities?.frigateImportProgress,
              localize: this._localization.localize,
              onAddCamera: this._addCamera,
              onAddFrigateCameras: this._addFrigateCameras,
              onEditAdditionalCamera: this._editAdditionalCamera,
              onEditCamera: this._editCamera,
              onRequestRemoveCamera: this._requestRemoveCamera,
            }),
          )}
        </${accordionItemTag}>
        <${accordionItemTag}
          heading=${this._t("editor.general_settings")}
          item-key="general"
          .icon=${"settings"}
        >
          ${this._renderSettingsSection("general", (settings) =>
            settings.renderGeneralSettings({
              ...commonSettings,
              onTitleChange: this._handleTitleChange,
              onTitleInput: this._handleTitleInput,
            }),
          )}
        </${accordionItemTag}>
        <${accordionItemTag}
          heading=${this._t("editor.stage_management")}
          item-key="stage-management"
          .icon=${"layout"}
        >
          ${this._renderSettingsSection("stage-management", (settings) =>
            settings.renderStageManagement({
              config: this._config,
              localize: this._localization.localize,
              onStageLayoutChange: this._handleStageLayoutChange,
              onStageLayoutReverse: this._handleStageLayoutReverse,
              onStageTypeChange: this._handleStageTypeChange,
            }),
          )}
        </${accordionItemTag}>
        ${
          this._config?.stage_type === "camera_only"
            ? staticHtml`<${accordionItemTag}
          heading=${this._t("editor.camera_only_configuration")}
          item-key="camera-only-configuration"
          .icon=${"camera"}
        >
          ${this._renderSettingsSection(
            "camera-only-configuration",
            (settings) =>
              settings.renderCameraOnlySettings({
                ...commonSettings,
                onConfigChange: (patch) => {
                  if (this._config)
                    this._applyDraft(
                      normalizeCardConfig({ ...this._config, ...patch }),
                      true,
                    );
                },
              }),
          )}
        </${accordionItemTag}>`
            : null
        }
        ${
          minimal
            ? staticHtml`<${accordionItemTag}
          heading=${this._t("editor.minimal_camera_configuration")}
          item-key="minimal-camera-configuration"
          .icon=${"camera"}
        >
          ${this._renderSettingsSection(
            "minimal-camera-configuration",
            (settings) =>
              settings.renderMinimalCameraSettings({
                ...commonSettings,
                onPlaybackChange: (key, value) => {
                  if (this._config)
                    this._applyDraft(
                      normalizeCardConfig({ ...this._config, [key]: value }),
                      true,
                    );
                },
                onActivityHighlightModeChange:
                  this._handleActivityHighlightModeChange,
                onMenuPositionChange:
                  this._handleMinimalCameraMenuPositionChange,
              }),
          )}
        </${accordionItemTag}>`
            : null
        }
        ${
          minimal
            ? staticHtml`<${accordionItemTag}
          heading=${this._t("editor.interactions")}
          item-key="interactions"
          .icon=${"tune"}
        >
          ${this._renderSettingsSection("interactions", (settings) =>
            settings.renderInteractionSettings({
              choosingOptionalInteraction: this._choosingOptionalInteraction,
              config: this._config,
              hass: this._interactionActionHass(),
              localize: this._localization.localize,
              onActionsChange: this._handleActionsChange,
              onAddOptionalInteraction: this._addOptionalInteraction,
              onRemoveOptionalInteraction: this._removeOptionalInteraction,
              onToggleOptionalInteractionChoices:
                this._toggleOptionalInteractionChoices,
              visibleOptionalInteractions: this._visibleOptionalInteractions,
            }),
          )}
        </${accordionItemTag}>`
            : null
        }
        ${
          minimal
            ? null
            : staticHtml`<${accordionItemTag}
          heading=${this._t("editor.live_media_player")}
          item-key="live-media-player"
          .icon=${"play"}
        >
          ${this._renderSettingsSection("live-media-player", (settings) =>
            settings.renderLiveMediaPlayerSettings({
              ...commonSettings,
              onSwitcherStyleChange: (value) => {
                if (this._config)
                  this._applyDraft(
                    normalizeCardConfig({
                      ...this._config,
                      camera_switcher_style: value,
                    }),
                    true,
                  );
              },
              onOverlayButtonsPositionChange:
                this._handleOverlayButtonsPositionChange,
              onPtzOverlayControlChange: this._handlePtzOverlayControlChange,
              onSlideAdvanceTimeChange: this._handleSlideAdvanceTimeChange,
              onSnapshotIntervalChange: (seconds) => {
                if (!this._config) return;
                this._applyDraft(
                  normalizeCardConfig({
                    ...this._config,
                    live_snapshot_interval: seconds,
                  }),
                  true,
                );
              },
              onSlideTransitionChange: this._handleSlideTransitionChange,
            }),
          )}
        </${accordionItemTag}>`
        }
        ${
          minimal
            ? null
            : staticHtml`<${accordionItemTag}
          heading=${this._t("editor.recorded_media_player")}
          item-key="recorded-media-player"
          .icon=${"events"}
        >
          ${this._renderSettingsSection("recorded-media-player", (settings) =>
            settings.renderRecordedMediaPlayerSettings({
              ...commonSettings,
              onPlayerTypeChange: this._handleRecordedMediaPlayerTypeChange,
            }),
          )}
        </${accordionItemTag}>`
        }
        ${
          minimal
            ? null
            : staticHtml`<${accordionItemTag}
          heading=${this._t("editor.reviews")}
          item-key="reviews"
          .icon=${"reviews"}
        >
          ${this._renderSettingsSection("reviews", (settings) =>
            settings.renderReviewSettings({
              ...commonSettings,
              onActivityHighlightModeChange:
                this._handleActivityHighlightModeChange,
              onAlertTakeoverModeChange: this._handleAlertTakeoverModeChange,
              onClassificationChange: this._handleReviewClassificationChange,
              onEventHistoryDaysChange: this._handleEventHistoryDaysChange,
            }),
          )}
        </${accordionItemTag}>`
        }
        ${
          this._config?.stage_type === "full"
            ? staticHtml`<${accordionItemTag}
          heading=${this._t("editor.preview_page")}
          item-key="preview-page"
          .icon=${"viewGrid"}
        >
          ${this._renderSettingsSection("preview-page", (settings) =>
            settings.renderPreviewPageSettings({
              config: this._config,
              hass: this._hass,
              sectionColumnSpan: this._haEditor.sectionColumnSpan,
              groups: this._previewGroups?.groups ?? [],
              groupsLoading: !this._previewGroups
                ? !this._previewGroupsLoadFailed
                : this._previewGroups.loading,
              groupsFailed:
                this._previewGroupsLoadFailed ||
                (this._previewGroups?.failed ?? false),
              onRetryGroups: () => {
                if (this._previewGroups) this._previewGroups.retry();
                else {
                  this._previewGroupsLoadFailed = false;
                  this._syncPreviewGroups();
                  this.requestUpdate();
                }
              },
              localize: this._localization.localize,
              onPreviewChange: this._handlePreviewPageChange,
            }),
          )}
        </${accordionItemTag}>`
            : null
        }
        ${
          !minimal
            ? staticHtml`<${accordionItemTag}
          heading=${this._t("editor.mobile_and_touch")}
          item-key="mobile-and-touch"
          .icon=${"tune"}
        >
          ${this._renderSettingsSection("mobile-and-touch", (settings) =>
            settings.renderMobileAndTouchSettings({
              ...commonSettings,
            }),
          )}
        </${accordionItemTag}>`
            : nothing
        }
        ${
          minimal
            ? null
            : staticHtml`<${accordionItemTag}
          heading=${this._t("editor.layout_settings")}
          item-key="layout"
          .icon=${"rulerSquare"}
        >
          ${this._renderSettingsSection("layout", (settings) =>
            settings.renderLayoutSettings(commonSettings),
          )}
        </${accordionItemTag}>`
        }
      </${accordionTag}>
      ${this._renderCameraDialog()}
      ${this._renderRemoveCameraDialog()}
    `;
  }

  private _syncPreviewGroups(): void {
    const active =
      this._openSection === "preview-page" &&
      this._config?.stage_type === "full";
    this._previewGroups?.configure(
      this._hass ? createHomeAssistantApi(this._hass) : undefined,
      this._config?.cameras.map((camera) => camera.entity_id) ?? [],
      active,
    );
    if (
      !active ||
      this._previewGroups ||
      this._previewGroupsLoad ||
      this._previewGroupsLoadFailed ||
      !this.isConnected
    )
      return;
    this._previewGroupsLoad = import("./preview-groups.controller")
      .then(({ PreviewGroupsEditorController }) => {
        this._previewGroups = new PreviewGroupsEditorController(this, () =>
          this._toasts.error(this._t("camera_groups.load_failed")),
        );
        if (this.isConnected) {
          this._syncPreviewGroups();
          this.requestUpdate();
        }
      })
      .catch(() => {
        this._previewGroupsLoadFailed = true;
        if (this.isConnected) {
          this._toasts.error(this._t("camera_groups.load_failed"));
          this.requestUpdate();
        }
      })
      .finally(() => {
        this._previewGroupsLoad = undefined;
      });
  }

  private _settingsSections?: typeof import("./settings-sections");
  private _settingsSectionsLoad?: Promise<void>;

  private _renderSettingsSection(
    key: EditorSectionKey,
    renderSection: (settings: typeof import("./settings-sections")) => unknown,
  ): unknown {
    if (this._openSection !== key) return nothing;
    if (this._settingsSections) return renderSection(this._settingsSections);
    this._settingsSectionsLoad ??= import("./settings-sections")
      .then((module) => {
        this._settingsSections = module;
        if (this.isConnected) this.requestUpdate();
      })
      .catch(() => {
        if (this.isConnected)
          this._toasts.error(this._t("editor.settings_load_failed"));
      });
    return nothing;
  }

  private _renderSection(
    key: EditorSectionKey,
    renderSection: () => unknown,
  ): unknown {
    return this._openSection === key ? renderSection() : nothing;
  }

  private readonly _handleSectionToggle = (
    event: CustomEvent<AccordionToggleDetail>,
  ): void => {
    const item = event.detail.item;
    if (!item.parentElement?.hasAttribute("data-s")) return;
    const key = item.itemKey as EditorSectionKey;
    const next = event.detail.open
      ? key
      : this._openSection === key
        ? undefined
        : this._openSection;
    if (next === this._openSection) return;
    if (next === "preview-page") this._previewGroupsLoadFailed = false;
    this._openSection = next;
    if (next === "camera") this._loadCameraSettings();
    this.requestUpdate();
  };

  private _interactionActionHass(): HomeAssistant | undefined {
    const source = this._hass;
    if (!source) return undefined;
    if (this._interactionHassSource === source) return this._interactionHass;
    this._interactionHassSource = source;
    const localizingSource = source as LocalizingHomeAssistant;
    if (typeof localizingSource.localize !== "function") {
      this._interactionHass = source;
      return source;
    }
    this._interactionHass = new Proxy(source, {
      get: (target, property, receiver) => {
        if (property !== "localize")
          return Reflect.get(target, property, receiver);
        return (key: string, ...args: unknown[]): string =>
          key === OPEN_LIVE_VIEW_LOCALIZATION_KEY
            ? this._t("editor.open_live_view")
            : localizingSource.localize(key, ...args);
      },
    });
    return this._interactionHass;
  }

  private _loadCameraDialogs(): void {
    this._cameraDialogsLoad ??= import("./camera-dialog")
      .then((module) => {
        this._cameraDialogs = module;
        if (this.isConnected) this.requestUpdate();
      })
      .catch(() => {
        this._cameraDialogsLoad = undefined;
        this._pendingRemoveCameraIndex = undefined;
        this._cancelCameraEdit(new Event("cancel"));
        if (this.isConnected)
          this._toasts.error(this._t("editor.settings_load_failed"));
      });
  }

  private _loadElements = (): void => {
    if (this._elementsLoading || this._elementsLoaded) return;
    this._elementsLoading = true;
    void import("./home-assistant-elements")
      .then(() => {
        this._elementsLoaded = true;
        this.requestUpdate();
      })
      .catch(() => {
        this._toasts.error(this._t("editor.settings_load_failed"));
      })
      .finally(() => {
        this._elementsLoading = false;
      });
  };

  private _renderCameraDialog() {
    if (!this._cameraDialogs) {
      if (this._cameraDraft) this._loadCameraDialogs();
      return nothing;
    }
    const camera = this._cameraDraft;
    if (!camera) {
      this._elementsDraftValid = true;
      this._elementsSecondLens = false;
    }
    const elementsCamera = this._elementsSecondLens
      ? (this._secondaryCameraDraft ?? camera)
      : camera;
    const secondaryOwner = camera
      ? this._groupOwner(this._cameraBaseline?.entity_id ?? camera.entity_id)
      : undefined;
    const sharedLightsGroupName = secondaryOwner
      ? secondaryOwner.group_name || this._cameraName(secondaryOwner.entity_id)
      : undefined;
    const streamSelector =
      camera?.connection === "frigate_go2rtc"
        ? (this._capabilities?.renderStreamSelector(
            this._hass,
            camera.frigate_stream,
            [
              this._t("editor.frigate_stream"),
              this._t("editor.frigate_stream_main"),
              this._t("editor.frigate_stream_help"),
            ],
            this._handleFrigateStreamChange,
          ) ?? nothing)
        : nothing;
    return this._cameraDialogs.renderCameraDialog({
      onActivitySensorsChange: (activity_sensors) => {
        if (!this._cameraDraft) return;
        this._cameraDraft = { ...this._cameraDraft, activity_sensors };
        this.requestUpdate();
      },
      onElementsOpen: (event: Event) => {
        if ((event as CustomEvent<AccordionToggleDetail>).detail?.open)
          this._loadElements();
      },
      elementsSettings:
        this._elementsLoaded && elementsCamera
          ? staticHtml`${
              this._secondaryCameraDraft
                ? html`<label class="elements-lens-selector"
                    >${this._t("editor.camera")}<select
                      .value=${this._elementsSecondLens ? "lens" : "main"}
                      .disabled=${!this._elementsDraftValid}
                      @change=${(event: Event) => {
                        this._elementsSecondLens =
                          (event.target as HTMLSelectElement).value === "lens";
                        this.requestUpdate();
                      }}
                    >
                      <option value="main">
                        ${camera?.title || this._cameraName(camera!.entity_id)}
                      </option>
                      <option value="lens">
                        ${this._t("editor.second_camera")} ·
                        ${this._secondaryCameraDraft.title || this._cameraName(this._secondaryCameraDraft.entity_id)}
                      </option>
                    </select></label
                  >`
                : nothing
            }<${unsafeStatic(CAMERA_ELEMENTS_EDITOR_TAG)}
        .value=${elementsCamera.home_assistant_elements} .hass=${this._hass} .entityId=${elementsCamera.entity_id} .camera=${elementsCamera} .cardConfig=${this._config} .localize=${this._localization.localize}
        @${unsafeStatic(CAMERA_ELEMENTS_CHANGE_EVENT)}=${(
          event: CustomEvent<{ value: unknown; valid: boolean }>,
        ) => {
          event.stopPropagation();
          if (this._elementsSecondLens && this._secondaryCameraDraft)
            this._secondaryCameraDraft = {
              ...this._secondaryCameraDraft,
              home_assistant_elements: event.detail.value,
            };
          else if (this._cameraDraft)
            this._cameraDraft = {
              ...this._cameraDraft,
              home_assistant_elements: event.detail.value,
            };
          this._elementsDraftValid = event.detail.valid;
          this.requestUpdate();
        }}
      ></${unsafeStatic(CAMERA_ELEMENTS_EDITOR_TAG)}>`
          : html`<ha-button @click=${this._loadElements}
              >${this._t("elements.configure")}</ha-button
            >`,
      additionalCameraSettings: camera
        ? this._renderAdditionalCameraSettings(camera)
        : nothing,
      additionalCameraSummary: camera
        ? this._additionalCameraSummary(camera)
        : "",
      camera,
      cameraEntityError: camera
        ? this._renderCameraEntityError(camera)
        : nothing,
      cameraGroupNameInput: this._cameraGroupNameInput,
      cameraName: (entityId) => this._cameraName(entityId),
      cameraOptionsSummary: camera ? this._cameraOptionsSummary(camera) : "",
      cameraTitleInput: this._cameraTitleInput,
      canCommit: this._cameraDraftCanCommit(),
      capabilities: this._capabilities,
      connectionName: camera ? this._connectionName(camera.connection) : "",
      connectionSourceSelector: this._connectionSourceSelector(),
      editing: this._editingCameraIndex !== undefined,
      frigateFallbackSelector: this._frigateFallbackSelector(),
      hass: this._hass,
      initialOpen: this._cameraDialogInitialOpen,
      lightSettings:
        camera && !secondaryOwner ? this._renderLightSettings(camera) : nothing,
      localize: this._localization.localize,
      onCameraEntityChange: this._handleCameraEntityChange,
      onCameraGroupNameInput: this._handleCameraGroupNameInput,
      onCameraTitleInput: this._handleCameraTitleInput,
      onCancel: this._cancelCameraEdit,
      onConnectionChange: this._handleConnectionChange,
      onFrigateFallbackChange: this._handleFrigateFallbackChange,
      onFrigateStreamChange: this._handleFrigateStreamChange,
      onSave: this._saveCameraEdit,
      onPtzEntityChange: this._handlePtzEntityChange,
      onPtzRotationChange: this._handlePtzRotationChange,
      renderBoolean: (key, label, value, disabled, description) =>
        this._renderCameraBoolean(key, label, value, disabled, description),
      sharedLightsGroupName,
      streamSelector,
    });
  }

  private _renderRemoveCameraDialog() {
    if (!this._cameraDialogs) {
      if (this._pendingRemoveCameraIndex !== undefined)
        this._loadCameraDialogs();
      return nothing;
    }
    const camera =
      this._pendingRemoveCameraIndex === undefined
        ? undefined
        : this._config?.cameras[this._pendingRemoveCameraIndex];
    return this._cameraDialogs.renderRemoveCameraDialog({
      cameraName: camera ? this._cameraDisplayName(camera) : "",
      localize: this._localization.localize,
      onCancel: this._cancelRemoveCamera,
      onConfirm: this._confirmRemoveCamera,
    });
  }

  private _renderLightSettings(camera: CameraConfig) {
    const pendingDuplicate = this._pendingLightIsDuplicate();
    const addLightLabel = this._t(
      camera.lights.length ? "editor.add_second_light" : "editor.add_light",
    );
    return html`<div class="linked-light-settings">
      ${camera.lights.map((light, index) => {
        const entityId = light.entity_id;
        const name = this._entityName(entityId);
        return html`<div class="linked-light-row">
          <ha-icon .icon=${light.icon ?? "mdi:lightbulb"}></ha-icon>
          <span class="linked-light-copy">
            <strong>${name}</strong>
            <small>${entityId}</small>
          </span>
          <ha-selector
            class="light-icon-selector"
            data-light-index=${String(index)}
            label=${this._t("editor.icon")}
            .hass=${this._hass}
            .selector=${ICON_SELECTOR}
            .value=${light.icon ?? DEFAULT_LIGHT_ICON}
            .required=${false}
            @value-changed=${this._handleLightIconChange}
          ></ha-selector>
          <button
            class="remove-light"
            type="button"
            data-light-index=${String(index)}
            title=${this._t("editor.remove_light")}
            aria-label=${this._t("editor.remove_light_named", { name })}
            @click=${this._requestRemoveLight}
          >
            ${renderIcon("remove")}
          </button>
        </div>`;
      })}
      ${
        this._addingLight
          ? html`<div class="add-light-form">
              <strong class="add-light-heading"
                >${this._t("editor.linked_light")}</strong
              >
              <div class="add-light-fields">
                <div class="add-light-field">
                  <span>${this._t("editor.light")}</span>
                  <ha-selector
                    class="pending-light-selector"
                    aria-label=${this._t("editor.light")}
                    aria-invalid=${pendingDuplicate ? "true" : "false"}
                    .hass=${this._hass}
                    .selector=${LIGHT_SELECTOR}
                    .value=${this._pendingLightEntityId}
                    .required=${true}
                    @value-changed=${this._handleLightEntityChange}
                  ></ha-selector>
                </div>
                <div class="add-light-field">
                  <span>${this._t("editor.icon")}</span>
                  <ha-selector
                    class="pending-light-icon-selector"
                    aria-label=${this._t("editor.icon")}
                    .hass=${this._hass}
                    .selector=${ICON_SELECTOR}
                    .value=${this._pendingLightIcon}
                    .required=${false}
                    @value-changed=${this._handlePendingLightIconChange}
                  ></ha-selector>
                </div>
              </div>
              ${
                pendingDuplicate
                  ? html`<small
                      class="capability-status add-light-feedback"
                      role="alert"
                    >
                      ${this._t("editor.light_already_linked")}
                    </small>`
                  : nothing
              }
              <div class="add-light-actions">
                <ha-button
                  appearance="plain"
                  variant="neutral"
                  size="s"
                  type="button"
                  @click=${this._cancelAddingLight}
                >
                  ${this._t("common.cancel")}
                </ha-button>
                <ha-button
                  appearance="accent"
                  variant="brand"
                  size="s"
                  type="button"
                  .disabled=${!this._pendingLightCanCommit()}
                  @click=${this._addLightToDraft}
                >
                  ${this._t("common.add")}
                </ha-button>
              </div>
            </div>`
          : camera.lights.length < MAX_LIGHTS_PER_CAMERA
            ? html`<ha-button
                class="add-light"
                appearance="filled-outlined"
                variant="neutral"
                size="s"
                type="button"
                title=${addLightLabel}
                @click=${this._startAddingLight}
              >
                <ha-icon slot="start" .icon=${DEFAULT_LIGHT_ICON}></ha-icon>
                ${addLightLabel}
              </ha-button>`
            : nothing
      }
    </div>`;
  }

  private _renderAdditionalCameraSettings(camera: CameraConfig) {
    const owner = this._config?.cameras.find(
      ({ entity_id: entityId, additional_camera: group }) =>
        group?.entity_id === camera.entity_id && entityId !== camera.entity_id,
    );
    if (owner) {
      return html`<p class="empty-camera-section">
        ${this._t("editor.camera_group_secondary", {
          group: owner.group_name || this._cameraName(owner.entity_id),
        })}
      </p>`;
    }
    if (!camera.additional_camera && !this._addingAdditionalCamera) {
      return staticHtml`<div class="camera-section-fields">
        <ha-button class="add-additional-camera" appearance="filled-outlined" variant="neutral" size="s" @click=${this._startAddingAdditionalCamera}>
          <ha-icon slot="start" icon="mdi:camera-plus"></ha-icon>${this._t("editor.add_second_camera")}
        </ha-button>
        <div class="additional-camera-help">
          <${accordionTag} .initialOpen=${"second-camera-help"}>
            <${accordionItemTag} density="compact" item-key="second-camera-help" heading=${this._t("editor.second_camera_help")}>
              <small class="capability-status">${this._t("editor.main_camera_controls_group")}</small>
            </${accordionItemTag}>
          </${accordionTag}>
        </div>
      </div>`;
    }
    const secondary =
      camera.additional_camera &&
      this._secondaryCameraDraft?.entity_id ===
        camera.additional_camera.entity_id
        ? this._secondaryCameraDraft
        : undefined;
    return html`<div class="camera-section-fields additional-camera-settings">
      <ha-selector
        label=${this._t("editor.second_camera")}
        .hass=${this._hass}
        .selector=${CAMERA_SELECTOR}
        .value=${camera.additional_camera?.entity_id ?? ""}
        .required=${true}
        @value-changed=${this._handleAdditionalCameraChange}
      ></ha-selector>
      ${this._renderAdditionalCameraError(camera)}
      <fieldset class="additional-layout-setting">
        <legend class="field-label">
          ${this._t("editor.live_view_layout")}
        </legend>
        <div class="additional-layout-options">
          ${(["side_by_side", "stacked"] as const).map(
            (layout) =>
              html`<label
                class=${`editor-choice${(camera.additional_camera?.layout ?? this._additionalCameraLayout) === layout ? " selected" : ""}`}
              >
                <input
                  type="radio"
                  name="additional-camera-layout"
                  value=${layout}
                  .checked=${(camera.additional_camera?.layout ?? this._additionalCameraLayout) === layout}
                  @change=${this._handleAdditionalCameraLayoutChange}
                />
                <strong
                  >${this._t(layout === "stacked" ? "editor.stacked" : "editor.side_by_side")}</strong
                >
              </label>`,
          )}
        </div>
      </fieldset>
      <small class="capability-status"
        >${this._t("editor.main_camera_controls_group")}</small
      >
      ${
        secondary
          ? html`<div class="secondary-camera-settings">
              <ha-input
                label=${this._t("editor.camera_title")}
                placeholder=${this._t("editor.camera_title_placeholder")}
                maxlength=${String(MAX_CAMERA_TITLE_LENGTH)}
                .value=${this._secondaryCameraTitleInput}
                @input=${this._handleSecondaryCameraTitleInput}
              >
                <span class="character-count" slot="end" aria-live="polite">
                  ${this._secondaryCameraTitleInput.length}/${MAX_CAMERA_TITLE_LENGTH}
                </span>
              </ha-input>
              <h3>${this._t("editor.connection_source")}</h3>
              <ha-selector
                class="secondary-connection-source"
                label=${this._t("editor.connection_source")}
                .hass=${this._hass}
                .selector=${this._connectionSourceSelector()}
                .value=${secondary.connection}
                .required=${true}
                @value-changed=${this._handleSecondaryConnectionChange}
              ></ha-selector>
              ${
                secondary.connection === "home_assistant"
                  ? this._renderSecondaryLowLatencyOption(secondary)
                  : html`<ha-selector
                        class="secondary-frigate-fallback"
                        label=${this._t("editor.frigate_fallback")}
                        .hass=${this._hass}
                        .selector=${this._frigateFallbackSelector()}
                        .value=${secondary.frigate_fallback}
                        .required=${true}
                        @value-changed=${
                          this._handleSecondaryFrigateFallbackChange
                        }
                      ></ha-selector>
                      ${
                        secondary.frigate_fallback === "hls"
                          ? this._renderSecondaryLowLatencyOption(secondary)
                          : nothing
                      }`
              }
            </div>`
          : nothing
      }
      <ha-button
        class="remove-additional-camera"
        appearance="plain"
        variant="brand"
        size="s"
        type="button"
        @click=${this._requestRemoveAdditionalCamera}
      >
        ${this._t("editor.remove_second_lens")}
      </ha-button>
    </div>`;
  }

  private _renderSecondaryLowLatencyOption(camera: CameraConfig) {
    const label = this._t("editor.low_latency_hls");
    return html`<ha-switch
      class="secondary-low-latency-hls boolean-option row-boolean-option camera-option"
      aria-label=${label}
      .checked=${camera.low_latency_hls}
      @change=${booleanControlValueChanged}
      @value-changed=${this._handleSecondaryLowLatencyChange}
      ><span class="camera-option-copy"
        ><strong>${label}</strong
        ><small>${this._t("editor.low_latency_hls_description")}</small></span
      ></ha-switch
    >`;
  }

  private _renderAdditionalCameraError(camera: CameraConfig) {
    const error = this._additionalCameraSelectionError(camera);
    return error
      ? html`<small class="field-error" role="alert">${error}</small>`
      : nothing;
  }

  private _renderCameraEntityError(camera: CameraConfig) {
    const duplicate = this._config?.cameras.some(
      ({ entity_id: entityId }, index) =>
        entityId === camera.entity_id && index !== this._editingCameraIndex,
    );
    return duplicate
      ? html`<small class="field-error" role="alert">
          ${this._t("editor.additional_camera_already_configured")}
        </small>`
      : nothing;
  }

  private _renderCameraBoolean(
    key: CameraBooleanConfigFlag,
    label: string,
    value: boolean,
    disabled = false,
    description?: string,
  ) {
    if (description)
      return html`<ha-switch
        class="boolean-option row-boolean-option camera-option"
        data-camera-config-key=${key}
        aria-label=${label}
        .checked=${value}
        .disabled=${disabled}
        @change=${booleanControlValueChanged}
        @value-changed=${this._handleCameraBooleanChange}
        ><span class="camera-option-copy"
          ><strong>${label}</strong><small>${description}</small></span
        ></ha-switch
      >`;
    return html`<ha-selector
      class="boolean-option"
      data-camera-config-key=${key}
      label=${label}
      .hass=${this._hass}
      .selector=${BOOLEAN_SELECTOR}
      .value=${value}
      .disabled=${disabled}
      @value-changed=${this._handleCameraBooleanChange}
    ></ha-selector>`;
  }

  private _connectionSourceSelector() {
    return {
      select: {
        mode: "dropdown",
        options: [
          {
            label: this._t("editor.home_assistant"),
            value: "home_assistant",
          },
          {
            label: this._t("editor.frigate_go2rtc"),
            value: "frigate_go2rtc",
            disabled:
              !this._capabilities ||
              this._capabilities.frigatePending ||
              !this._capabilities.frigateAvailable,
          },
        ],
      },
    } as const;
  }

  private _frigateFallbackSelector() {
    return {
      select: {
        mode: "dropdown",
        options: [
          { label: this._t("editor.mse"), value: "mse" },
          { label: this._t("editor.hls_testing"), value: "hls" },
        ],
      },
    } as const;
  }

  private _seedDirtyState(): void {
    if (this._haEditor.isNestedCardEdit()) return;
    if (this._dirtyContext && this._baseline && !this._dirtySeeded) {
      this._dirtySeeded = true;
      seedDirtyState(
        this._dirtyContext,
        this._serializeDraft(
          this._baseline,
          this._baselineOptionalInteractions,
        ),
      );
      if (
        this._config &&
        (this._configSignature !== this._baselineSignature ||
          !interactionSetsEqual(
            this._visibleOptionalInteractions,
            this._baselineOptionalInteractions,
          ))
      ) {
        updateDirtyState(
          this._dirtyContext,
          this._serializeDraft(this._config),
        );
      }
    }
  }

  private _handleTitleInput(event: Event): void {
    this._updateTitleInput(event, false);
  }

  private _handleTitleChange(event: Event): void {
    this._updateTitleInput(event, true);
  }

  private _updateTitleInput(event: Event, commitConfig: boolean): void {
    const input = event.currentTarget as InputElement;
    const sanitized = sanitizePlainTextInput(input.value, {
      maxLength: MAX_CARD_TITLE_LENGTH,
    });
    if (input.value !== sanitized) input.value = sanitized;
    this._updateTitle(sanitized, commitConfig);
  }

  private readonly _handleEventHistoryDaysChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._config) return;
    const value = Number(event.detail.value);
    if (
      !Number.isInteger(value) ||
      value < MIN_EVENT_HISTORY_DAYS ||
      value > MAX_EVENT_HISTORY_DAYS
    ) {
      return;
    }
    this._applyDraft(
      normalizeCardConfig({ ...this._config, event_history_days: value }),
      true,
    );
  };

  private _updateTitle(rawTitle: string, commitConfig: boolean): void {
    const title = normalizeCardTitle(rawTitle);
    if (!this._config || title.length === 0) {
      return;
    }

    const nextConfig = normalizeCardConfig({ ...this._config, title });
    this._applyDraft(nextConfig, commitConfig);
  }

  private readonly _handleCameraEntityChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    const value = eventString(event);
    if (value === this._cameraDraft.entity_id) return;
    const baseline = this._cameraBaseline;
    const settings =
      baseline?.entity_id === value
        ? baseline
        : createDefaultCameraConfig(value);
    this._cameraDraft = {
      ...this._cameraDraft,
      entity_id: value,
      activity_sensors: settings.activity_sensors,
      connection: settings.connection,
      frigate_fallback: settings.frigate_fallback,
      frigate_stream: settings.frigate_stream,
      ptz_enabled: settings.ptz_enabled,
      ptz_entity: settings.ptz_entity,
      ptz_optical_zoom: settings.ptz_optical_zoom,
      ptz_rotation: settings.ptz_rotation,
      two_way_talk_enabled: settings.two_way_talk_enabled,
    };
    if (settings === baseline) {
      this._capabilities?.cancelDefaults("main");
      this._checkCapabilities(value, settings.connection);
    } else {
      this._initializeCamera("main", value);
    }
    this.requestUpdate();
  };

  private readonly _handleConnectionChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    const connection = eventString(event) as LiveConnectionType;
    if (connection !== "home_assistant" && connection !== "frigate_go2rtc")
      return;
    this._capabilities?.cancelDefaults("main");
    this._cameraDraft = { ...this._cameraDraft, connection };
    this._checkCapabilities(this._cameraDraft.entity_id, connection);
    this.requestUpdate();
  };

  private readonly _handleFrigateFallbackChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    const value = eventString(event) as FrigateFallbackTransport;
    if (value !== "mse" && value !== "hls") return;
    this._cameraDraft = { ...this._cameraDraft, frigate_fallback: value };
    this.requestUpdate();
  };

  private readonly _handleFrigateStreamChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    this._cameraDraft = {
      ...this._cameraDraft,
      frigate_stream: eventString(event).trim() || undefined,
    };
    this.requestUpdate();
  };

  private readonly _handleCameraTitleInput = (event: Event): void => {
    if (!this._cameraDraft) return;
    const input = event.currentTarget as InputElement;
    const sanitized = sanitizeCameraTitleInput(input.value);
    if (input.value !== sanitized) input.value = sanitized;
    this._cameraTitleInput = sanitized;
    this._cameraDraft = {
      ...this._cameraDraft,
      title: normalizeCameraTitle(sanitized),
    };
    this.requestUpdate();
  };

  private readonly _handleCameraGroupNameInput = (event: Event): void => {
    if (!this._cameraDraft?.additional_camera) return;
    const input = event.currentTarget as InputElement;
    const sanitized = sanitizeCameraTitleInput(input.value);
    if (input.value !== sanitized) input.value = sanitized;
    this._cameraGroupNameInput = sanitized;
    this._cameraDraft = {
      ...this._cameraDraft,
      group_name: normalizeCameraTitle(sanitized),
    };
    this.requestUpdate();
  };

  private readonly _handleSecondaryCameraTitleInput = (event: Event): void => {
    if (!this._secondaryCameraDraft) return;
    const input = event.currentTarget as InputElement;
    const sanitized = sanitizeCameraTitleInput(input.value);
    if (input.value !== sanitized) input.value = sanitized;
    this._secondaryCameraTitleInput = sanitized;
    this._secondaryCameraDraft = {
      ...this._secondaryCameraDraft,
      title: normalizeCameraTitle(sanitized),
    };
    this.requestUpdate();
  };

  private readonly _handleSecondaryConnectionChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._secondaryCameraDraft) return;
    const connection = eventString(event) as LiveConnectionType;
    if (connection !== "home_assistant" && connection !== "frigate_go2rtc")
      return;
    this._capabilities?.cancelDefaults("secondary");
    this._secondaryCameraDraft = {
      ...this._secondaryCameraDraft,
      connection,
    };
    this.requestUpdate();
  };

  private readonly _handleSecondaryFrigateFallbackChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._secondaryCameraDraft) return;
    const frigateFallback = eventString(event) as FrigateFallbackTransport;
    if (frigateFallback !== "mse" && frigateFallback !== "hls") return;
    this._secondaryCameraDraft = {
      ...this._secondaryCameraDraft,
      frigate_fallback: frigateFallback,
    };
    this.requestUpdate();
  };

  private readonly _handleSecondaryLowLatencyChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._secondaryCameraDraft || typeof event.detail.value !== "boolean")
      return;
    this._secondaryCameraDraft = {
      ...this._secondaryCameraDraft,
      low_latency_hls: event.detail.value,
    };
    this.requestUpdate();
  };

  private readonly _startAddingAdditionalCamera = (): void => {
    this._addingAdditionalCamera = true;
    this._additionalCameraLayout = "side_by_side";
    this.requestUpdate();
  };

  private readonly _handleAdditionalCameraChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    const entityId = eventString(event);
    if (!entityId) return;
    const existing = this._cameraDraft.additional_camera;
    const groupName = existing
      ? this._cameraDraft.group_name
      : nextCameraGroupTitle(this._config?.cameras ?? []);
    const existingSecondary = this._config?.cameras.find(
      ({ entity_id: configuredId }) => configuredId === entityId,
    );
    this._secondaryCameraBaseline = existingSecondary;
    this._secondaryCameraDraft = existingSecondary
      ? { ...existingSecondary }
      : this._createGroupedSecondary(this._cameraDraft, entityId);
    this._secondaryCameraTitleInput = this._secondaryCameraDraft.title;
    this._cameraDraft = {
      ...this._cameraDraft,
      group_name: groupName,
      additional_camera: {
        entity_id: entityId,
        layout: existing?.layout ?? this._additionalCameraLayout,
      },
    };
    this._cameraGroupNameInput = groupName ?? "";
    if (existingSecondary) this._capabilities?.cancelDefaults("secondary");
    else this._initializeCamera("secondary", entityId);
    this.requestUpdate();
  };

  private readonly _handleAdditionalCameraLayoutChange = (
    event: Event,
  ): void => {
    const input = event.currentTarget as HTMLInputElement;
    const layout = input.value;
    if (
      !this._cameraDraft ||
      !input.checked ||
      (layout !== "side_by_side" && layout !== "stacked")
    )
      return;
    this._additionalCameraLayout = layout;
    if (this._cameraDraft.additional_camera)
      this._cameraDraft = {
        ...this._cameraDraft,
        additional_camera: { ...this._cameraDraft.additional_camera, layout },
      };
    this.requestUpdate();
  };

  private readonly _requestRemoveAdditionalCamera = (): void => {
    const lens = this._cameraDraft?.additional_camera;
    if (!lens) {
      this._removeAdditionalCamera();
      return;
    }
    this._cameraDialogs?.requestRemoval(
      this.renderRoot,
      this._t("editor.remove_second_lens_confirmation", {
        name: this._secondaryCameraDraft
          ? this._cameraDisplayName(this._secondaryCameraDraft)
          : this._cameraName(lens.entity_id),
      }),
      () => this._removeAdditionalCamera(),
    );
  };

  private _removeAdditionalCamera(): void {
    if (!this._cameraDraft) return;
    this._capabilities?.cancelDefaults("secondary");
    this._addingAdditionalCamera = false;
    this._cameraDraft = {
      ...this._cameraDraft,
      additional_camera: undefined,
      group_name: undefined,
    };
    this._secondaryCameraBaseline = undefined;
    this._secondaryCameraDraft = undefined;
    this._secondaryCameraTitleInput = "";
    this._cameraGroupNameInput = "";
    this.requestUpdate();
  }

  private readonly _handlePtzEntityChange = (
    event: ValueChangedEvent,
  ): void => {
    const draft = this._cameraDraft;
    if (draft?.connection !== "home_assistant") return;
    const ptzEntity = eventString(event) || undefined;
    if (ptzEntity === draft.ptz_entity) return;
    this._capabilities?.cancelDefaults("main");
    this._cameraDraft = { ...draft, ptz_entity: ptzEntity };
    this._capabilities?.checkPtz(draft.entity_id, draft.connection, ptzEntity);
    this.requestUpdate();
  };

  private readonly _handlePtzRotationChange = (event: Event): void => {
    const input = event.currentTarget as HTMLInputElement;
    if (!this._cameraDraft || !input.checked) return;
    const rotation = Number(input.value);
    if (!(PTZ_CONTROL_ROTATIONS as readonly number[]).includes(rotation))
      return;
    this._cameraDraft = {
      ...this._cameraDraft,
      ptz_rotation: rotation as CameraConfig["ptz_rotation"],
    };
    this.requestUpdate();
  };

  private readonly _handleCameraBooleanChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft || typeof event.detail.value !== "boolean") return;
    const key = (event.currentTarget as HTMLElement).dataset.cameraConfigKey as
      CameraBooleanConfigFlag | undefined;
    if (!key) return;
    this._cameraDraft = {
      ...this._cameraDraft,
      [key]: event.detail.value,
    };
    this.requestUpdate();
  };

  private readonly _handleLightEntityChange = (
    event: ValueChangedEvent,
  ): void => {
    this._pendingLightEntityId = eventString(event);
    this.requestUpdate();
  };

  private readonly _startAddingLight = (): void => {
    this._addingLight = true;
    this._pendingLightEntityId = "";
    this._pendingLightIcon = DEFAULT_LIGHT_ICON;
    this.requestUpdate();
  };

  private readonly _cancelAddingLight = (): void => {
    this._addingLight = false;
    this._pendingLightEntityId = "";
    this._pendingLightIcon = DEFAULT_LIGHT_ICON;
    this.requestUpdate();
  };

  private _pendingLightIsDuplicate(): boolean {
    return Boolean(
      this._pendingLightEntityId &&
      this._cameraDraft?.lights.some(
        ({ entity_id: entityId }) => entityId === this._pendingLightEntityId,
      ),
    );
  }

  private _pendingLightCanCommit(): boolean {
    return Boolean(
      this._cameraDraft &&
      this._pendingLightEntityId.startsWith("light.") &&
      this._cameraDraft.lights.length < MAX_LIGHTS_PER_CAMERA &&
      !this._pendingLightIsDuplicate(),
    );
  }

  private readonly _addLightToDraft = (): void => {
    if (!this._cameraDraft || !this._pendingLightCanCommit()) return;
    this._cameraDraft = {
      ...this._cameraDraft,
      lights: [
        ...this._cameraDraft.lights,
        {
          entity_id: this._pendingLightEntityId,
          ...(this._pendingLightIcon &&
          this._pendingLightIcon !== DEFAULT_LIGHT_ICON
            ? { icon: this._pendingLightIcon }
            : {}),
        },
      ],
    };
    this._cancelAddingLight();
  };

  private readonly _requestRemoveLight = (event: Event): void => {
    if (!this._cameraDraft) return;
    const index = Number(
      (event.currentTarget as HTMLElement).dataset.lightIndex,
    );
    const light = this._cameraDraft.lights[index];
    if (!light) return;
    this._cameraDialogs?.requestRemoval(
      this.renderRoot,
      this._t("editor.remove_light_confirmation", {
        name: this._entityName(light.entity_id),
      }),
      () => {
        if (!this._cameraDraft) return;
        const lights = this._cameraDraft.lights.filter(
          (item) => item !== light,
        );
        this._cameraDraft = { ...this._cameraDraft, lights };
        this.requestUpdate();
      },
    );
  };

  private readonly _handleLightIconChange = (
    event: ValueChangedEvent,
  ): void => {
    if (!this._cameraDraft) return;
    const index = Number(
      (event.currentTarget as HTMLElement).dataset.lightIndex,
    );
    const current = this._cameraDraft.lights[index];
    if (!current) return;
    const value = eventString(event);
    const lights = [...this._cameraDraft.lights];
    lights[index] = {
      entity_id: current.entity_id,
      ...(value && value !== DEFAULT_LIGHT_ICON ? { icon: value } : {}),
    };
    this._cameraDraft = { ...this._cameraDraft, lights };
    this.requestUpdate();
  };

  private readonly _handlePendingLightIconChange = (
    event: ValueChangedEvent,
  ): void => {
    this._pendingLightIcon = eventString(event) || DEFAULT_LIGHT_ICON;
    this.requestUpdate();
  };

  private readonly _addCamera = (): void => {
    if ((this._config?.cameras.length ?? 0) >= MAX_CAMERAS) return;
    this._editingCameraIndex = undefined;
    this._addingAdditionalCamera = false;
    this._cameraDialogInitialOpen = "camera";
    this._cameraBaseline = undefined;
    this._cameraDraft = createDefaultCameraConfig();
    this._secondaryCameraBaseline = undefined;
    this._secondaryCameraDraft = undefined;
    this._secondaryCameraTitleInput = "";
    this._cameraGroupNameInput = "";
    this._cameraTitleInput = "";
    this._cancelAddingLight();
    this._capabilities?.reset();
    void this._loadCapabilities();
    this.requestUpdate();
  };

  private readonly _editCamera = (event: Event): void => {
    const index = Number(
      (event.currentTarget as HTMLElement).dataset.cameraIndex,
    );
    this._openCameraEditor(index);
  };

  private readonly _editAdditionalCamera = (event: Event): void => {
    const index = Number(
      (event.currentTarget as HTMLElement).dataset.cameraIndex,
    );
    this._openCameraEditor(index, "additional-camera");
  };

  private _openCameraEditor(index: number, initialOpen = "camera"): void {
    const camera = this._config?.cameras[index];
    if (!camera) return;
    this._editingCameraIndex = index;
    this._addingAdditionalCamera = false;
    this._additionalCameraLayout =
      camera.additional_camera?.layout ?? "side_by_side";
    this._cameraDialogInitialOpen = initialOpen;
    this._cameraBaseline = camera;
    this._cameraDraft = { ...camera };
    const secondary = camera.additional_camera
      ? this._config?.cameras.find(
          ({ entity_id: entityId }) =>
            entityId === camera.additional_camera?.entity_id,
        )
      : undefined;
    this._secondaryCameraBaseline = secondary;
    this._secondaryCameraDraft = secondary ? { ...secondary } : undefined;
    this._secondaryCameraTitleInput = secondary?.title ?? "";
    this._cameraGroupNameInput = camera.group_name ?? "";
    this._cameraTitleInput = camera.title;
    this._cancelAddingLight();
    this._checkCapabilities(camera.entity_id, camera.connection);
    this.requestUpdate();
  }

  private readonly _requestRemoveCamera = (event: Event): void => {
    const index = Number(
      (event.currentTarget as HTMLElement).dataset.cameraIndex,
    );
    if (!this._config?.cameras[index]) return;
    this._pendingRemoveCameraIndex = index;
    this.requestUpdate();
  };

  private readonly _cancelRemoveCamera = (event?: Event): void => {
    event?.preventDefault();
    this._pendingRemoveCameraIndex = undefined;
    this.requestUpdate();
  };

  private readonly _confirmRemoveCamera = (event: Event): void => {
    event.preventDefault();
    const index = this._pendingRemoveCameraIndex;
    if (index === undefined || !this._config?.cameras[index]) return;
    const cameras = [...this._config.cameras];
    const [removed] = cameras.splice(index, 1);
    if (removed?.additional_camera) {
      const secondaryIndex = cameras.findIndex(
        ({ entity_id: entityId }) =>
          entityId === removed.additional_camera?.entity_id,
      );
      if (secondaryIndex >= 0) cameras.splice(secondaryIndex, 1);
    }
    if (removed) {
      for (
        let cameraIndex = 0;
        cameraIndex < cameras.length;
        cameraIndex += 1
      ) {
        const camera = cameras[cameraIndex];
        if (camera?.additional_camera?.entity_id !== removed.entity_id)
          continue;
        cameras[cameraIndex] = {
          ...camera,
          additional_camera: undefined,
          group_name: undefined,
        };
      }
    }
    this._pendingRemoveCameraIndex = undefined;
    this._applyCameraList(cameras);
  };

  private readonly _cancelCameraEdit = (event: Event): void => {
    event.preventDefault();
    this._cameraBaseline = undefined;
    this._cameraDraft = undefined;
    this._secondaryCameraBaseline = undefined;
    this._secondaryCameraDraft = undefined;
    this._secondaryCameraTitleInput = "";
    this._cameraGroupNameInput = "";
    this._cameraTitleInput = "";
    this._cancelAddingLight();
    this._capabilities?.reset();
    this._editingCameraIndex = undefined;
    this._addingAdditionalCamera = false;
    this._cameraDialogInitialOpen = "camera";
    this.requestUpdate();
  };

  private readonly _saveCameraEdit = (event: Event): void => {
    event.preventDefault();
    if (!this._config || !this._cameraDraftCanCommit() || !this._cameraDraft)
      return;
    const cameras = [...this._config.cameras];
    const previousSecondaryId =
      this._editingCameraIndex === undefined
        ? undefined
        : cameras[this._editingCameraIndex]?.additional_camera?.entity_id;
    if (this._editingCameraIndex === undefined) cameras.push(this._cameraDraft);
    else {
      const previousEntityId = cameras[this._editingCameraIndex]?.entity_id;
      cameras[this._editingCameraIndex] = this._cameraDraft;
      if (
        previousEntityId &&
        previousEntityId !== this._cameraDraft.entity_id
      ) {
        for (let index = 0; index < cameras.length; index += 1) {
          const camera = cameras[index];
          if (camera?.additional_camera?.entity_id !== previousEntityId)
            continue;
          cameras[index] = {
            ...camera,
            additional_camera: {
              ...camera.additional_camera,
              entity_id: this._cameraDraft.entity_id,
            },
          };
        }
      }
    }
    const nextSecondaryId = this._cameraDraft.additional_camera?.entity_id;
    if (previousSecondaryId && previousSecondaryId !== nextSecondaryId) {
      const previousSecondaryIndex = cameras.findIndex(
        ({ entity_id: entityId }) => entityId === previousSecondaryId,
      );
      if (previousSecondaryIndex >= 0)
        cameras.splice(previousSecondaryIndex, 1);
    }
    if (nextSecondaryId) {
      const mainIndex = cameras.findIndex(
        ({ entity_id: entityId }) => entityId === this._cameraDraft?.entity_id,
      );
      const secondary =
        this._secondaryCameraDraft?.entity_id === nextSecondaryId
          ? this._secondaryCameraDraft
          : this._createGroupedSecondary(this._cameraDraft, nextSecondaryId);
      const secondaryIndex = cameras.findIndex(
        ({ entity_id: entityId }) => entityId === nextSecondaryId,
      );
      if (secondaryIndex >= 0) cameras[secondaryIndex] = secondary;
      else cameras.splice(mainIndex + 1, 0, secondary);
    }
    this._cameraBaseline = undefined;
    this._cameraDraft = undefined;
    this._secondaryCameraBaseline = undefined;
    this._secondaryCameraDraft = undefined;
    this._secondaryCameraTitleInput = "";
    this._cameraGroupNameInput = "";
    this._cameraTitleInput = "";
    this._cancelAddingLight();
    this._editingCameraIndex = undefined;
    this._addingAdditionalCamera = false;
    this._cameraDialogInitialOpen = "camera";
    this._applyCameraList(cameras);
  };

  private _loadCapabilities(): Promise<CameraCapabilityController> {
    return (this._capabilitiesLoad ??=
      import("./camera-capability.controller").then(
        ({ CameraCapabilityController }) =>
          (this._capabilities ??= new CameraCapabilityController(this, () =>
            this._hass ? createHomeAssistantApi(this._hass) : undefined,
          )),
      ));
  }

  private _loadCameraSettings(): void {
    if (!this._cameraSettingsView)
      void import("./camera-settings-section").then(
        ({ renderCameraSettings }) => {
          this._cameraSettingsView = renderCameraSettings;
          this.requestUpdate();
        },
      );
    if (this._hass && this.isConnected)
      void this._loadCapabilities().then((capabilities) => {
        if (this.isConnected) return capabilities.loadFrigateCameras();
      });
  }

  private readonly _addFrigateCameras = async (
    ids: readonly string[],
  ): Promise<void> => {
    const capabilities = this._capabilities;
    if (!this._config || !capabilities || this._cameraDraft) return;
    const additions = await capabilities.buildFrigateCameras(ids);
    const cameras = this._config?.cameras;
    if (!this.isConnected || !cameras || !additions.length) return;
    const newCameras = additions
      .filter(
        ({ entity_id }) =>
          !cameras.some((camera) => camera.entity_id === entity_id),
      )
      .slice(0, MAX_CAMERAS - cameras.length);
    if (newCameras.length) this._applyCameraList([...cameras, ...newCameras]);
  };

  private _initializeCamera(
    lens: "main" | "secondary",
    entityId: string,
  ): void {
    const initialize = (capabilities: CameraCapabilityController) => {
      const read = () =>
        lens === "main" ? this._cameraDraft : this._secondaryCameraDraft;
      if (!this.isConnected || read()?.entity_id !== entityId) return;
      return capabilities.initializeCamera(lens, entityId, (defaults) => {
        const draft = read();
        if (!draft || draft.entity_id !== entityId) return;
        if (lens === "main") {
          this._cameraDraft = { ...draft, ...defaults };
          capabilities.check(entityId, this._cameraDraft.connection);
        } else if (defaults) {
          this._secondaryCameraDraft = { ...draft, ...defaults };
        }
      });
    };
    if (this._capabilities) void initialize(this._capabilities);
    else void this._loadCapabilities().then(initialize);
  }

  private _checkCapabilities(
    entityId: string,
    connection: LiveConnectionType,
  ): void {
    void this._loadCapabilities().then((capabilities) => {
      if (
        this._cameraDraft?.entity_id !== entityId ||
        this._cameraDraft.connection !== connection
      ) {
        return;
      }
      capabilities.check(entityId, connection, this._cameraDraft.ptz_entity);
    });
  }

  private readonly _handleCameraReorder = (
    event: CustomEvent<SortableReorderDetail>,
  ): void => {
    const ownsEvent = event
      .composedPath()
      .some(
        (target) =>
          target instanceof HTMLElement &&
          target.dataset.sortableScope === "cameras",
      );
    if (!this._config || !ownsEvent) return;
    event.stopPropagation();
    const { fromIndex, toIndex } = event.detail;
    const items = [...cameraPresentationItems(this._config.cameras)];
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= items.length ||
      toIndex >= items.length
    )
      return;
    const [item] = items.splice(fromIndex, 1);
    if (!item) return;
    items.splice(toIndex, 0, item);
    this._applyCameraList(items.flatMap(({ cameras }) => cameras));
  };

  private _applyCameraList(cameras: readonly CameraConfig[]): void {
    if (!this._config) return;
    this._applyDraft(normalizeCardConfig({ ...this._config, cameras }), true);
  }

  private _additionalCameraSelectionError(camera: CameraConfig): string {
    const issue = additionalCameraSelectionIssue(
      camera,
      this._config?.cameras ?? [],
      this._cameraBaseline?.additional_camera?.entity_id,
    );
    return issue ? this._t(`editor.additional_camera_${issue}`) : "";
  }

  private _createGroupedSecondary(
    main: CameraConfig,
    entityId: string,
  ): CameraConfig {
    return createGroupedSecondaryCamera(main, entityId);
  }

  private _cameraDraftCanCommit(): boolean {
    return (
      this._elementsDraftValid &&
      (!this._hass || this._capabilities !== undefined) &&
      !this._capabilities?.defaultsPending &&
      canCommitCameraDraft({
        baseline: this._cameraBaseline,
        cameraName: (entityId) => this._cameraName(entityId),
        cameras: this._config?.cameras ?? [],
        draft: this._cameraDraft,
        editingCameraIndex: this._editingCameraIndex,
        secondaryBaseline: this._secondaryCameraBaseline,
        secondaryDraft: this._secondaryCameraDraft,
      })
    );
  }

  private _cameraName(entityId: string): string {
    return this._entityName(entityId).replace(/^camera\./, "");
  }

  private _cameraDisplayName(camera: CameraConfig): string {
    return camera.additional_camera
      ? camera.group_name || this._cameraName(camera.entity_id)
      : camera.title || this._cameraName(camera.entity_id);
  }

  private _groupOwner(entityId: string): CameraConfig | undefined {
    return this._config?.cameras.find(
      ({ additional_camera: group }) => group?.entity_id === entityId,
    );
  }

  private _entityName(entityId: string): string {
    const friendlyName = this._hass?.states[entityId]?.attributes.friendly_name;
    if (typeof friendlyName === "string" && friendlyName.trim())
      return friendlyName;
    const separator = entityId.indexOf(".");
    return (
      separator >= 0 ? entityId.slice(separator + 1) : entityId
    ).replaceAll("_", " ");
  }

  private _connectionName(connection: LiveConnectionType): string {
    return connection === "frigate_go2rtc"
      ? this._t("editor.frigate_go2rtc")
      : this._t("editor.home_assistant");
  }

  private _additionalCameraSummary(camera: CameraConfig): string {
    const group = camera.additional_camera;
    if (!group) return this._t("editor.not_configured");
    const secondary =
      this._secondaryCameraDraft?.entity_id === group.entity_id
        ? this._secondaryCameraDraft
        : this._config?.cameras.find(
            ({ entity_id: entityId }) => entityId === group.entity_id,
          );
    return [
      secondary?.title || this._cameraName(group.entity_id),
      this._t(
        group.layout === "stacked" ? "editor.stacked" : "editor.side_by_side",
      ),
      this._connectionName(secondary?.connection ?? camera.connection),
    ].join(" · ");
  }

  private _cameraAudioSummary(camera: CameraConfig): string {
    const devices = [
      camera.start_live_unmuted_pc_tablet
        ? this._t("editor.pc_tablet")
        : undefined,
      camera.start_live_unmuted_phone
        ? this._t("editor.mobile_phone")
        : undefined,
    ].filter((device): device is string => Boolean(device));
    return devices.length
      ? this._t("editor.unmuted", { devices: devices.join(", ") })
      : this._t("editor.muted");
  }

  private _cameraOptionsSummary(camera: CameraConfig): string {
    return [
      this._cameraAudioSummary(camera),
      camera.two_way_talk_enabled ? this._t("editor.two_way_talk") : undefined,
      camera.ptz_enabled ? this._t("editor.ptz") : undefined,
    ]
      .filter((option): option is string => Boolean(option))
      .join(" · ");
  }

  private _cameraSummary(camera: CameraConfig): string {
    const group = camera.additional_camera;
    const groupSummary = group
      ? `${this._t("editor.camera_group_members", {
          main: camera.title || this._cameraName(camera.entity_id),
          secondary:
            this._config?.cameras.find(
              ({ entity_id: entityId }) => entityId === group.entity_id,
            )?.title || this._cameraName(group.entity_id),
        })} · ${this._t(
          group.layout === "stacked" ? "editor.stacked" : "editor.side_by_side",
        )} · `
      : "";
    const connection =
      camera.connection === "frigate_go2rtc"
        ? `${this._t("editor.frigate_go2rtc")} · ${
            camera.frigate_fallback === "hls"
              ? this._t("editor.hls_testing")
              : this._t("editor.mse")
          }`
        : camera.low_latency_hls
          ? this._t("editor.low_latency_hls")
          : this._t("editor.standard_hls");
    const talk = camera.two_way_talk_enabled
      ? ` · ${this._t("editor.two_way_talk")}`
      : "";
    const ptz = camera.ptz_enabled ? ` · ${this._t("editor.ptz")}` : "";
    return `${groupSummary}${connection} · ${this._cameraAudioSummary(
      camera,
    )}${talk}${ptz}`;
  }

  private readonly _handleConfigChange = (event: ValueChangedEvent): void => {
    if (!this._config) {
      return;
    }
    const key =
      event.detail.key ??
      (event.currentTarget as HTMLElement).dataset.configKey;
    if (!key) {
      return;
    }
    const next: Record<string, unknown> = {
      ...this._config,
      [key]: event.detail.value,
    };
    this._applyDraft(normalizeCardConfig(next), true);
  };

  private readonly _handlePreviewPageChange = (
    key: keyof PreviewPageConfig,
    value: unknown,
  ): void => {
    if (!this._config) return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        preview_page: { ...this._config.preview_page, [key]: value },
      }),
      true,
    );
  };

  private readonly _handleRecordedMediaPlayerTypeChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as RecordedMediaPlayerType;
    if (
      value !== "draggable" &&
      value !== "bottom_drawer" &&
      !(
        value === "video_overlay" &&
        this._config.stage_type !== "minimal_camera_only"
      )
    )
      return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        recorded_media_player_type: value,
      }),
      true,
    );
  };

  private readonly _handleStageTypeChange = (event: Event): void => {
    if (!this._config) return;
    const input = event.currentTarget as HTMLInputElement;
    if (!input.checked) return;
    const stageType = input.value;
    if (
      stageType !== "full" &&
      stageType !== "camera_only" &&
      stageType !== "minimal_camera_only"
    )
      return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        stage_flow: defaultStageFlow(stageType),
        stage_type: stageType,
      }),
      true,
    );
  };

  private readonly _handleActionsChange = (event: ValueChangedEvent): void => {
    if (!this._config) return;
    if (typeof event.detail?.value !== "object" || event.detail.value === null)
      return;
    const actions = event.detail.value as Record<string, unknown>;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        ...actions,
        hold_action:
          "hold_action" in actions
            ? (actions.hold_action ?? { action: "none" })
            : this._config.hold_action,
        double_tap_action:
          "double_tap_action" in actions
            ? (actions.double_tap_action ?? { action: "none" })
            : this._config.double_tap_action,
      }),
      true,
    );
  };

  private readonly _toggleOptionalInteractionChoices = (): void => {
    this._choosingOptionalInteraction = !this._choosingOptionalInteraction;
    this.requestUpdate();
  };

  private readonly _addOptionalInteraction = (event: Event): void => {
    if (!this._config) return;
    const name = (event.currentTarget as HTMLElement).dataset.interaction;
    if (name !== "hold_action" && name !== "double_tap_action") return;
    this._visibleOptionalInteractions.add(name);
    this._choosingOptionalInteraction = false;
    this._interactionStructureChanged();
  };

  private readonly _removeOptionalInteraction = (event: Event): void => {
    if (!this._config) return;
    const name = (event.currentTarget as HTMLElement).dataset.interaction;
    if (name !== "hold_action" && name !== "double_tap_action") return;
    this._visibleOptionalInteractions.delete(name);
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        [name]: { action: "none" },
      }),
      true,
    );
    this._interactionStructureChanged();
  };

  private _interactionStructureChanged(): void {
    if (!this._config) return;
    this._syncDraftStatus();
    this.requestUpdate();
    const nestedEdit = this._haEditor.isNestedCardEdit();
    if (this._dirtyContext && !nestedEdit) {
      updateDirtyState(this._dirtyContext, this._serializeDraft(this._config));
    } else {
      this._dispatchConfigChange(this._config);
    }
  }

  private readonly _handleStageLayoutChange = (event: Event): void => {
    if (!this._config) return;
    const input = event.currentTarget as HTMLInputElement;
    const profile = input.dataset.stageProfile;
    if (!input.checked || (profile !== "default" && profile !== "phone"))
      return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        stage_flow: { ...this._config.stage_flow, [profile]: [input.value] },
      }),
      true,
    );
  };

  private readonly _handleStageLayoutReverse = (event: Event): void => {
    if (!this._config) return;
    const input = event.currentTarget as HTMLInputElement;
    if (!isReversibleStageLayout(input.value)) return;
    const layouts = new Set(this._config.reversed_stage_layouts);
    if (input.checked) layouts.add(input.value);
    else layouts.delete(input.value);
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        reversed_stage_layouts: [...layouts],
      }),
      true,
    );
  };

  private readonly _handleOverlayButtonsPositionChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    const { value } = event.detail;
    if (!this._config || (value !== "left" && value !== "right")) return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        live_media_player_overlay_buttons_position: value,
      }),
      true,
    );
  };

  private readonly _handlePtzOverlayControlChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as PtzOverlayControl;
    if (value !== "none" && value !== "overlay" && value !== "side_drawer") {
      return;
    }
    this._applyDraft(
      normalizeCardConfig({ ...this._config, ptz_overlay_control: value }),
      true,
    );
  };

  private readonly _handleMinimalCameraMenuPositionChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as MinimalCameraMenuPosition;
    if (value !== "top_left" && value !== "top_right") return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        minimal_camera_menu_position: value,
      }),
      true,
    );
  };

  private readonly _handleAlertTakeoverModeChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as AlertTakeoverMode;
    if (value !== "alerts" && value !== "detections" && value !== "both") {
      return;
    }
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        alert_detection_takeover: value,
      }),
      true,
    );
  };

  private readonly _handleActivityHighlightModeChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as ActivityClassificationMode;
    if (!isActivityClassificationMode(value)) return;
    this._applyDraft(
      normalizeCardConfig({
        ...this._config,
        alert_detection_highlight: value,
      }),
      true,
    );
  };

  private readonly _handleReviewClassificationChange = (
    key: "review_display" | "alert_detection_thumbnail_outline",
    value: string,
  ): void => {
    if (
      !this._config ||
      !isActivityClassificationMode(value) ||
      (key === "review_display" && value === "off")
    )
      return;
    this._applyDraft(
      normalizeCardConfig({ ...this._config, [key]: value }),
      true,
    );
  };

  private readonly _handleSlideTransitionChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = event.detail.value as SlideTransition;
    if (value !== "none" && value !== "slide" && value !== "fade") return;
    this._applyDraft(
      normalizeCardConfig({ ...this._config, slide_transition: value }),
      true,
    );
  };

  private readonly _handleSlideAdvanceTimeChange = (
    event: CustomEvent<SegmentedControlValueDetail>,
  ): void => {
    if (!this._config) return;
    const value = Number(event.detail.value) as SlideAdvanceSeconds;
    if (value !== 5 && value !== 10 && value !== 20 && value !== 30) return;
    this._applyDraft(
      normalizeCardConfig({ ...this._config, slide_advance_time: value }),
      true,
    );
  };

  private _applyDraft(nextConfig: CardConfig, commitConfig: boolean): void {
    const nextSignature = cardConfigSignature(nextConfig);
    const changed = !this._config || nextSignature !== this._configSignature;
    const nestedEdit = this._haEditor.isNestedCardEdit();
    if (changed) {
      if (this._config) this._trackSectionKeys(this._config, nextConfig);
      this._config = nextConfig;
      this._configSignature = nextSignature;
      this._syncDraftStatus();
      this.requestUpdate();

      if (this._dirtyContext && !nestedEdit) {
        updateDirtyState(this._dirtyContext, this._serializeDraft(nextConfig));
      }
    }

    if (
      commitConfig &&
      (nestedEdit ||
        (!this._dirtyContext && nextSignature !== this._baselineSignature))
    ) {
      this._dispatchConfigChange(nextConfig);
    }

    if (this._previewTimer) {
      clearTimeout(this._previewTimer);
    }
    if (changed) {
      if (commitConfig) {
        this._previewTimer = undefined;
        this._publishDraftPreview(nextConfig, nextSignature);
      } else {
        this._previewTimer = setTimeout(() => {
          this._previewTimer = undefined;
          this._publishDraftPreview(nextConfig, nextSignature);
          if (nestedEdit) this._dispatchConfigChange(nextConfig);
        }, EDITOR_TEXT_PREVIEW_DELAY_MS);
      }
    }
  }

  private _syncDraftStatus(): void {
    if (!this._baseline || !this._config) return;
    this._pendingSections.clear();
    for (const [key, section] of this._sectionKeys) {
      if (
        JSON.stringify(this._baseline[key]) !==
        JSON.stringify(this._config[key])
      ) {
        this._pendingSections.add(section);
      }
    }
    const interactionsChanged = !interactionSetsEqual(
      this._visibleOptionalInteractions,
      this._baselineOptionalInteractions,
    );
    if (interactionsChanged) {
      this._pendingSections.add("interactions");
    }
    const changed =
      this._configSignature !== this._baselineSignature || interactionsChanged;
    if (changed === this._draftStatusChanged) return;
    this._draftStatusChanged = changed;
    if (changed) {
      this._toasts.warning(this._t("editor.unsaved_changes"), {
        icon: "packageOutline",
        key: EDITOR_STATUS_KEY,
        persistent: true,
      });
    } else {
      this._toasts.success(this._t("editor.no_pending_changes"), {
        icon: "packageOutline",
        key: EDITOR_STATUS_KEY,
        persistent: true,
      });
    }
  }

  private _trackSectionKeys(previous: CardConfig, current: CardConfig): void {
    if (!this._openSection) return;
    for (const key in current) {
      if (JSON.stringify(previous[key]) !== JSON.stringify(current[key])) {
        this._sectionKeys.set(key, this._openSection);
      }
    }
  }

  private _t(
    ...parameters: Parameters<LocalizationController["localize"]>
  ): string {
    return this._localization.localize(...parameters);
  }

  private _publishDraftPreview(config: CardConfig, signature: string): void {
    this._publishPreview(signature === this._baselineSignature ? null : config);
  }

  private _publishPreview(config: CardConfig | null): void {
    window.dispatchEvent(
      new CustomEvent<PreviewDraftDetail>(EDITOR_PREVIEW_DRAFT_EVENT, {
        detail: {
          baselineSignature: this._baselineSignature,
          config,
        },
      }),
    );
  }

  private _dispatchConfigChange(config: CardConfig): void {
    const yamlConfig = this._serializeDraft(config);
    const signature = JSON.stringify(yamlConfig);
    if (signature === this._lastDispatchedConfigSignature) return;
    this._lastDispatchedConfigSignature = signature;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: yamlConfig },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private readonly _handleDocumentClick = (event: Event): void => {
    if (!this._config || !this._haEditor.isSaveClick(event)) {
      return;
    }
    const yamlConfig = this._serializeDraft(this._config);
    if (!this._haEditor.commitDraftForSave(yamlConfig)) {
      this._dispatchConfigChange(this._config);
    }
  };

  private _serializeDraft(
    config: CardConfig,
    visibleInteractions = this._visibleOptionalInteractions,
  ): YamlCardConfig {
    const yaml = toYamlCardConfig(config) as Record<string, unknown>;
    for (const name of visibleInteractions) {
      yaml[name] = config[name];
    }
    return yaml as YamlCardConfig;
  }

  static styles = [
    themeTokens,
    booleanControlStyles,
    cardEditorStyles,
    controlTooltipStyles,
  ];
}

function eventString(event: ValueChangedEvent): string {
  return typeof event.detail.value === "string"
    ? event.detail.value.trim()
    : "";
}

function interactionSetsEqual(
  left: ReadonlySet<OptionalInteractionName>,
  right: ReadonlySet<OptionalInteractionName>,
): boolean {
  return left.size === right.size && [...left].every((name) => right.has(name));
}

if (!customElements.get(EDITOR_TAG)) {
  customElements.define(EDITOR_TAG, CardEditor);
}

declare global {
  interface HTMLElementTagNameMap {
    [EDITOR_TAG]: CardEditor;
  }
}
