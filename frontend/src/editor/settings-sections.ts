import { html } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

export { renderStageManagement } from "./stage-management-section";

import {
  DEFAULT_PREVIEW_PAGE_CONFIG,
  DEFAULT_LIVE_SNAPSHOT_INTERVAL,
  LIVE_SNAPSHOT_INTERVALS,
  type LiveSnapshotInterval,
  PREVIEW_GRID_MAX_COLUMNS,
  PREVIEW_GRID_NARROW_MAX_COLUMNS,
  PREVIEW_GRID_PHONE_MAX_COLUMNS,
  type CardConfig,
  type PreviewPageConfig,
  type RecordedMediaPlayerType,
} from "../core/config";
import {
  ADMINISTRATION_PATH,
  APP_NAME,
  DEFAULT_EVENT_HISTORY_DAYS,
  EDITOR_GENERAL_INFO_TAG,
  EDITOR_HEIGHT_SELECTOR_TAG,
  MAX_CARD_TITLE_LENGTH,
  MAX_EVENT_HISTORY_DAYS,
  MIN_EVENT_HISTORY_DAYS,
} from "../core/constants";
import type { HomeAssistant } from "../core/home-assistant";
import type { CameraGroup } from "../api/camera-groups";
import { cameraGroupLabel } from "../ui/camera-group-label";
import {
  localizeAdditionalCatalog,
  type LocalizeFunction,
} from "../core/localization";
import settingsEnglish from "../locales/editor/settings-en.json";
import type {
  SegmentedControlOption,
  SegmentedControlValueDetail,
} from "../ui/segmented-control";
import "../ui/number-stepper";
import { booleanControlValueChanged } from "./boolean-control";
import { renderEditorSettingsGroup } from "./settings-group";

export { renderInteractionSettings } from "./interaction-settings-section";

export type BooleanConfigFlag =
  | "camera_bar_rounded_corners"
  | "camera_bar_rounded_corners_phone"
  | "camera_bar_shadows"
  | "camera_bar_shadows_phone"
  | "camera_rounded_corners"
  | "camera_rounded_corners_phone"
  | "camera_shadows"
  | "camera_shadows_phone"
  | "preview_camera_rounded_corners"
  | "preview_camera_rounded_corners_phone"
  | "preview_camera_shadows"
  | "preview_camera_shadows_phone"
  | "camera_switcher_overlay"
  | "display_event_type_badges"
  | "display_object_badges"
  | "display_zone"
  | "edge_to_edge_phone"
  | "event_rounded_corners"
  | "event_rounded_corners_phone"
  | "event_shadows"
  | "event_shadows_phone"
  | "minimal_camera_show_fullscreen_button"
  | "minimal_camera_show_mute_button"
  | "minimal_camera_show_pip_button"
  | "minimal_camera_show_source_label"
  | "minimal_camera_show_snapshot_button"
  | "mobile_data_saving"
  | "outer_padding"
  | "outer_padding_phone"
  | "outer_shadows"
  | "outer_shadows_phone"
  | "rounded_outer_corners"
  | "rounded_outer_corners_phone"
  | "start_alert_takeover_on"
  | "use_theme_video_background"
  | "view_timelapse_on_thumbnail_hover";

interface ValueChangedEvent extends Event {
  readonly detail: { readonly value?: unknown };
}

interface CommonSectionOptions {
  readonly config?: CardConfig;
  readonly hass?: HomeAssistant;
  readonly localize: LocalizeFunction;
  readonly onChange: (event: ValueChangedEvent) => void;
}

interface GeneralSettingsOptions extends CommonSectionOptions {
  readonly onTitleChange: (event: Event) => void;
  readonly onTitleInput: (event: Event) => void;
}

interface MinimalCameraSettingsOptions extends CommonSectionOptions {
  readonly onPlaybackChange: (
    key: "minimal_camera_live" | "minimal_camera_snapshot_interval",
    value: unknown,
  ) => void;
  readonly onActivityHighlightModeChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
  readonly onMenuPositionChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
}

type MobileAndTouchSettingsOptions = CommonSectionOptions;

interface LiveMediaPlayerSettingsOptions extends CommonSectionOptions {
  readonly onSnapshotIntervalChange: (seconds: LiveSnapshotInterval) => void;
  readonly onSwitcherStyleChange: (value: "full" | "icon") => void;
  readonly onOverlayButtonsPositionChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
  readonly onPtzOverlayControlChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
  readonly onSlideAdvanceTimeChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
  readonly onSlideTransitionChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
}

interface RecordedMediaPlayerSettingsOptions extends CommonSectionOptions {
  readonly onPlayerTypeChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
}

interface ReviewSettingsOptions extends CommonSectionOptions {
  readonly onActivityHighlightModeChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;
  readonly onAlertTakeoverModeChange: (
    event: CustomEvent<SegmentedControlValueDetail>,
  ) => void;

  readonly onClassificationChange: (
    key: "review_display" | "alert_detection_thumbnail_outline",
    value: string,
  ) => void;
  readonly onEventHistoryDaysChange: (event: ValueChangedEvent) => void;
}

const generalInfoTag = unsafeStatic(EDITOR_GENERAL_INFO_TAG);
const heightSelectorTag = unsafeStatic(EDITOR_HEIGHT_SELECTOR_TAG);

function renderBooleanOption(
  options: CommonSectionOptions,
  key: BooleanConfigFlag,
  label: string,
  value: boolean,
  description?: string,
) {
  return html`<div class="boolean-row">
    <ha-switch
      class="boolean-option row-boolean-option"
      data-config-key=${key}
      aria-label=${label}
      .checked=${value}
      @change=${booleanControlValueChanged}
      @value-changed=${options.onChange}
      ><span class="boolean-label"
        >${label}${description ? html`<small class="boolean-description">${description}</small>` : null}</span
      ></ha-switch
    >
  </div>`;
}

function renderVideoBackgroundOption(
  options: CommonSectionOptions,
  replacesBlur = false,
) {
  const settingsText = localizeAdditionalCatalog(
    settingsEnglish,
    options.hass?.locale?.language ?? options.hass?.language,
  );
  return renderBooleanOption(
    options,
    "use_theme_video_background",
    options.localize("editor.use_theme_video_background"),
    options.config?.use_theme_video_background === true,
    settingsText(
      replacesBlur
        ? "editor.use_theme_video_background_blur_description"
        : "editor.use_theme_video_background_description",
    ),
  );
}

function renderSegmentedSetting(
  dataSetting: string,
  label: string,
  localize: LocalizeFunction,
  value: string,
  onChange: (event: CustomEvent<SegmentedControlValueDetail>) => void,
  choices?: readonly SegmentedControlOption[],
  description?: string,
) {
  return html`<div class="segmented-setting">
    <span class="segmented-setting-label">${label}</span>
    ${description ? html`<span class="segmented-setting-description">${description}</span>` : null}
    <wzc-segmented-control
      class="editor-segmented-control"
      data-setting=${dataSetting}
      appearance="compact"
      mode="radio"
      .label=${label}
      .options=${
        choices ??
        ([
          {
            label: localize("editor.alert_detection_takeover_off"),
            value: "off",
          },
          {
            label: localize("editor.alert_detection_takeover_alerts"),
            value: "alerts",
          },
          {
            label: localize("editor.alert_detection_takeover_detections"),
            value: "detections",
          },
          {
            label: localize("editor.alert_detection_takeover_both"),
            value: "both",
          },
        ] satisfies readonly SegmentedControlOption[])
      }
      .value=${value}
      @wzc-segmented-control-value=${onChange}
    ></wzc-segmented-control>
  </div>`;
}

function takeoverOptions(
  localize: LocalizeFunction,
  useOnlyLabels = false,
): readonly SegmentedControlOption[] {
  return [
    {
      label: localize(
        useOnlyLabels
          ? "editor.alert_detection_takeover_alerts"
          : "filter.alerts",
      ),
      value: "alerts",
    },
    {
      label: localize(
        useOnlyLabels
          ? "editor.alert_detection_takeover_detections"
          : "filter.detections",
      ),
      value: "detections",
    },
    { label: localize("editor.alert_detection_takeover_both"), value: "both" },
  ];
}

interface PreviewPageSettingsOptions {
  readonly config?: CardConfig;
  readonly hass?: HomeAssistant;
  readonly sectionColumnSpan?: number;
  readonly groups: readonly CameraGroup[];
  readonly groupsLoading: boolean;
  readonly groupsFailed: boolean;
  readonly onRetryGroups: () => void;
  readonly localize: LocalizeFunction;
  readonly onPreviewChange: (
    key: keyof PreviewPageConfig,
    value: unknown,
  ) => void;
}

function renderPreviewMetadataOption(
  options: PreviewPageSettingsOptions,
  label: string,
  value: boolean,
) {
  return html`<div class="boolean-row">
    <ha-switch
      class="boolean-option row-boolean-option"
      data-setting="preview-show-meta"
      aria-label=${label}
      .checked=${value}
      @change=${booleanControlValueChanged}
      @value-changed=${(event: ValueChangedEvent) => options.onPreviewChange("show_meta", event.detail.value)}
      ><span class="boolean-label segmented-setting-label"
        >${label}</span
      ></ha-switch
    >
  </div>`;
}

export function renderPreviewPageSettings(options: PreviewPageSettingsOptions) {
  const { config, localize, onPreviewChange } = options;
  const preview = config?.preview_page ?? DEFAULT_PREVIEW_PAGE_CONFIG;
  const haColumns = (config?.grid_options as { columns?: unknown } | undefined)
    ?.columns;
  const span = options.sectionColumnSpan;
  const narrowSection =
    span !== undefined &&
    (span <= 2 || (typeof haColumns === "number" && haColumns <= 24));
  const standardMax = narrowSection
    ? PREVIEW_GRID_NARROW_MAX_COLUMNS
    : PREVIEW_GRID_MAX_COLUMNS;
  const gridText = localizeAdditionalCatalog(
    settingsEnglish,
    options.hass?.locale?.language ?? options.hass?.language,
  );
  const groupOptions = options.groups.map((group) => ({
    value: group.id,
    label: cameraGroupLabel(
      group,
      options.groups,
      localize("camera_groups.custom_source", { app: APP_NAME }),
      localize("camera_groups.provider_source"),
    ),
  }));
  const selected =
    preview?.camera_groups ?? options.groups.map((group) => group.id);
  const known = new Set(groupOptions.map((group) => group.value));
  for (const id of selected)
    if (!known.has(id))
      groupOptions.push({
        value: id,
        label: localize("editor.preview_group_unavailable", { id }),
      });
  const allowed = new Set(groupOptions.map((group) => group.value));
  return html`
    <div class="segmented-setting">
      <span class="segmented-setting-label" id="preview-groups-label"
        >${localize("editor.preview_camera_groups")}</span
      >
      <span class="segmented-setting-description"
        >${localize("editor.preview_groups_help")}
        <a href=${ADMINISTRATION_PATH} target="_blank" rel="noopener"
          >${localize("editor.manage_groups")}</a
        ></span
      >
      <ha-selector
        data-setting="preview-camera-groups"
        aria-labelledby="preview-groups-label"
        .hass=${options.hass}
        .selector=${{ select: { multiple: true, mode: "dropdown", options: groupOptions } }}
        .value=${selected}
        .disabled=${options.groupsLoading}
        @value-changed=${(event: ValueChangedEvent) => {
          if (options.groupsLoading || !Array.isArray(event.detail.value))
            return;
          const next = [
            ...new Set(
              event.detail.value.filter(
                (id): id is string => typeof id === "string" && allowed.has(id),
              ),
            ),
          ];
          if (
            next.length === selected.length &&
            next.every((id) => selected.includes(id))
          )
            return;
          onPreviewChange("camera_groups", next);
        }}
      ></ha-selector>
      ${options.groupsLoading ? html`<span class="segmented-setting-description" role="status">${localize("editor.preview_groups_loading")}</span>` : options.groupsFailed ? html`<ha-button @click=${options.onRetryGroups}>${localize("editor.preview_groups_retry")}</ha-button>` : null}
    </div>
    ${renderSegmentedSetting(
      "preview-live",
      localize("editor.preview_camera_live"),
      localize,
      preview?.live ?? "alert",
      (event) => onPreviewChange("live", event.detail.value),
      cameraLiveOptions(localize),
      localize("editor.preview_live_help"),
    )}
    <div class="segmented-setting">
      ${renderPreviewMetadataOption(options, localize("editor.preview_show_meta"), preview?.show_meta !== false)}
      <span class="segmented-setting-description"
        >${localize("editor.preview_meta_help")}</span
      >
    </div>
    ${renderSegmentedSetting(
      "preview-snapshot-interval",
      localize("editor.preview_snapshot_interval"),
      localize,
      String(preview?.snapshot_interval ?? 10),
      (event) =>
        onPreviewChange("snapshot_interval", Number(event.detail.value)),
      snapshotIntervalOptions(localize),
      localize("editor.preview_snapshot_help"),
    )}
    ${renderEditorSettingsGroup(
      "preview-grid-columns",
      gridText("editor.preview_grid_columns"),
      html`<div class="preview-grid-settings-list">
          <wzc-number-stepper
            .label=${gridText("editor.preview_grid_columns_phone")}
            .localize=${localize}
            .max=${PREVIEW_GRID_PHONE_MAX_COLUMNS}
            .value=${preview.grid_columns_phone}
            @wzc-number-stepper-change=${(event: ValueChangedEvent) =>
              onPreviewChange("grid_columns_phone", event.detail.value)}
          ></wzc-number-stepper>
          <wzc-number-stepper
            .label=${gridText("editor.preview_grid_columns_standard")}
            .localize=${localize}
            .max=${standardMax}
            .value=${Math.min(preview.grid_columns, standardMax)}
            @wzc-number-stepper-change=${(event: ValueChangedEvent) =>
              onPreviewChange("grid_columns", event.detail.value)}
          ></wzc-number-stepper>
        </div>
        ${
          narrowSection
            ? html`<div class="segmented-setting-description">
                ${gridText("editor.preview_grid_columns_limited", { max: standardMax })}
              </div>`
            : null
        }`,
    )}
  `;
}

export function renderGeneralSettings(options: GeneralSettingsOptions) {
  return staticHtml`
    <${generalInfoTag} .hass=${options.hass}></${generalInfoTag}>
    <ha-input
      required
      auto-validate
      maxlength=${String(MAX_CARD_TITLE_LENGTH)}
      label=${options.localize("editor.title")}
      .value=${options.config?.title ?? ""}
      @input=${options.onTitleInput}
      @change=${options.onTitleChange}
    ></ha-input>
  `;
}

export function renderMobileAndTouchSettings(
  options: MobileAndTouchSettingsOptions,
) {
  const { config, localize } = options;
  return html`
    ${renderBooleanOption(
      options,
      "mobile_data_saving",
      localize("editor.mobile_data_saving"),
      config?.mobile_data_saving === true,
    )}
  `;
}

function cameraLiveOptions(localize: LocalizeFunction) {
  return [
    {
      label: localize("editor.preview_live_detection"),
      value: "detection",
    },
    { label: localize("editor.preview_live_alert"), value: "alert" },
    {
      label: localize("editor.alert_detection_takeover_both"),
      value: "both",
    },
    { label: localize("editor.preview_live_always"), value: "always" },
  ];
}
function snapshotIntervalOptions(localize: LocalizeFunction) {
  return [5, 10, 30, 60].map((seconds) => ({
    label:
      seconds === 60
        ? localize("editor.preview_one_minute")
        : localize("editor.preview_seconds", { seconds }),
    value: String(seconds),
  }));
}

export function renderMinimalCameraSettings(
  options: MinimalCameraSettingsOptions,
) {
  const { config, localize } = options;
  return html`<div class="minimal-camera-selectors">
      ${renderSegmentedSetting(
        "minimal-camera-live",
        localize("editor.preview_camera_live"),
        localize,
        config?.minimal_camera_live ?? "always",
        (event) =>
          options.onPlaybackChange("minimal_camera_live", event.detail.value),
        cameraLiveOptions(localize),
        localize("editor.preview_live_help"),
      )}
      ${renderSegmentedSetting(
        "alert-detection-highlight",
        localize("editor.alert_detection_highlight"),
        localize,
        config?.alert_detection_highlight ?? "both",
        options.onActivityHighlightModeChange,
        undefined,
        localize("editor.alert_detection_outline_description"),
      )}
      ${renderSegmentedSetting(
        "minimal-camera-snapshot-interval",
        localize("editor.preview_snapshot_interval"),
        localize,
        String(config?.minimal_camera_snapshot_interval ?? 10),
        (event) =>
          options.onPlaybackChange(
            "minimal_camera_snapshot_interval",
            Number(event.detail.value),
          ),
        snapshotIntervalOptions(localize),
        localize("editor.preview_snapshot_help"),
      )}
      <div class="segmented-setting">
        <span class="segmented-setting-label">
          ${localize("editor.minimal_camera_menu_position")}
        </span>
        <span class="segmented-setting-description"
          >${localize("editor.minimal_camera_menu_position_help")}</span
        >
        <wzc-segmented-control
          class="editor-segmented-control"
          data-setting="minimal-camera-menu-position"
          appearance="compact"
          .label=${localize("editor.minimal_camera_menu_position")}
          .options=${
            [
              {
                label: localize("editor.minimal_camera_menu_left"),
                value: "top_left",
              },
              {
                label: localize("editor.minimal_camera_menu_right"),
                value: "top_right",
              },
            ] satisfies readonly SegmentedControlOption[]
          }
          .value=${config?.minimal_camera_menu_position ?? "top_left"}
          @wzc-segmented-control-value=${options.onMenuPositionChange}
        ></wzc-segmented-control>
      </div>
    </div>
    <div class="divided-settings-list">
      ${renderBooleanOption(
        options,
        "edge_to_edge_phone",
        localize("editor.edge_to_edge_phone"),
        config?.edge_to_edge_phone !== false,
      )}
      ${renderBooleanOption(
        options,
        "minimal_camera_show_snapshot_button",
        localize("editor.minimal_camera_show_snapshot_button"),
        config?.minimal_camera_show_snapshot_button !== false,
      )}
      ${renderBooleanOption(
        options,
        "minimal_camera_show_mute_button",
        localize("editor.minimal_camera_show_mute_button"),
        config?.minimal_camera_show_mute_button !== false,
      )}
      ${renderBooleanOption(
        options,
        "minimal_camera_show_fullscreen_button",
        localize("editor.minimal_camera_show_fullscreen_button"),
        config?.minimal_camera_show_fullscreen_button !== false,
      )}
      ${renderBooleanOption(
        options,
        "minimal_camera_show_pip_button",
        localize("editor.minimal_camera_show_pip_button"),
        config?.minimal_camera_show_pip_button !== false,
      )}
      ${renderBooleanOption(
        options,
        "minimal_camera_show_source_label",
        localize("editor.minimal_camera_show_source_label"),
        config?.minimal_camera_show_source_label !== false,
      )}
      ${renderVideoBackgroundOption(options)}
    </div>`;
}

export function renderLiveMediaPlayerSettings(
  options: LiveMediaPlayerSettingsOptions,
) {
  const { config, localize } = options;
  const settingsText = localizeAdditionalCatalog(
    settingsEnglish,
    options.hass?.locale?.language ?? options.hass?.language,
  );
  const ptzOptions: readonly SegmentedControlOption[] = [
    { label: localize("editor.ptz_overlay_none"), value: "none" },
    { label: localize("editor.ptz_overlay_overlay"), value: "overlay" },
    { label: localize("editor.ptz_overlay_side_drawer"), value: "side_drawer" },
  ];
  return html`
    ${renderSegmentedSetting(
      "live-overlay-buttons-position",
      localize("editor.overlay_buttons_position"),
      localize,
      config?.live_media_player_overlay_buttons_position ?? "right",
      options.onOverlayButtonsPositionChange,
      [
        { label: localize("editor.position_left"), value: "left" },
        { label: localize("editor.position_right"), value: "right" },
      ],
    )}
    <div class="segmented-setting">
      <span class="segmented-setting-label" id="ptz-overlay-control-label">
        ${localize("editor.ptz_overlay_control")}
      </span>
      <wzc-segmented-control
        class="editor-segmented-control"
        data-setting="ptz-overlay-control"
        appearance="compact"
        .label=${localize("editor.ptz_overlay_control")}
        .options=${ptzOptions}
        .value=${config?.ptz_overlay_control ?? "overlay"}
        @wzc-segmented-control-value=${options.onPtzOverlayControlChange}
      ></wzc-segmented-control>
    </div>
    <div class="segmented-setting">
      <span class="segmented-setting-label">
        ${localize("editor.slide_transition")}
      </span>
      <wzc-segmented-control
        class="editor-segmented-control"
        data-setting="slide-transition"
        appearance="compact"
        .label=${localize("editor.slide_transition")}
        .options=${
          [
            { label: localize("editor.slide_transition_none"), value: "none" },
            {
              label: localize("editor.slide_transition_slide"),
              value: "slide",
            },
            { label: localize("editor.slide_transition_fade"), value: "fade" },
          ] satisfies readonly SegmentedControlOption[]
        }
        .value=${config?.slide_transition ?? "slide"}
        @wzc-segmented-control-value=${options.onSlideTransitionChange}
      ></wzc-segmented-control>
    </div>
    <div class="segmented-setting">
      <span class="segmented-setting-label">
        ${localize("editor.slide_advance_time")}
      </span>
      <wzc-segmented-control
        class="editor-segmented-control"
        data-setting="slide-advance-time"
        appearance="compact"
        .label=${localize("editor.slide_advance_time")}
        .options=${
          [5, 10, 20, 30].map((seconds) => ({
            label: localize("editor.slide_advance_seconds", { seconds }),
            value: String(seconds),
          })) satisfies readonly SegmentedControlOption[]
        }
        .value=${String(config?.slide_advance_time ?? 10)}
        @wzc-segmented-control-value=${options.onSlideAdvanceTimeChange}
      ></wzc-segmented-control>
    </div>
    <div class="divided-settings-list live-settings-toggles">
      ${renderVideoBackgroundOption(options, true)}
      ${renderBooleanOption(
        options,
        "camera_switcher_overlay",
        localize("editor.camera_switcher_overlay"),
        config?.camera_switcher_overlay === true,
        localize("editor.camera_switcher_overlay_description"),
      )}
      ${
        config?.camera_switcher_overlay === true
          ? renderSegmentedSetting(
              "camera-switcher-style",
              localize("editor.camera_switcher_style"),
              localize,
              config.camera_switcher_style,
              ({ detail: { value } }) => {
                if (value === "full" || value === "icon")
                  options.onSwitcherStyleChange(value);
              },
              [
                {
                  label: localize("editor.camera_title"),
                  value: "full",
                },
                {
                  label: localize("editor.camera_switcher_icon"),
                  value: "icon",
                },
              ],
            )
          : null
      }
    </div>
    ${renderSegmentedSetting(
      "live-snapshot-interval",
      localize("editor.preview_snapshot_interval"),
      localize,
      String(config?.live_snapshot_interval ?? DEFAULT_LIVE_SNAPSHOT_INTERVAL),
      ({ detail: { value } }) => {
        const interval = LIVE_SNAPSHOT_INTERVALS.find(
          (seconds) => String(seconds) === value,
        );
        if (interval !== undefined) options.onSnapshotIntervalChange(interval);
      },
      LIVE_SNAPSHOT_INTERVALS.map((seconds) => ({
        label: localize("editor.slide_advance_seconds", { seconds }),
        value: String(seconds),
      })),
      settingsText("editor.live_snapshot_interval_description"),
    )}
  `;
}

export function renderRecordedMediaPlayerSettings(
  options: RecordedMediaPlayerSettingsOptions,
) {
  const { config, localize } = options;
  return html`
    <div class="segmented-setting">
      <span class="segmented-setting-label">
        ${localize("editor.recorded_media_player_type")}
      </span>
      <wzc-segmented-control
        class="editor-segmented-control"
        data-setting="recorded-media-player-type"
        appearance="compact"
        mode="radio"
        .label=${localize("editor.recorded_media_player_type")}
        .options=${
          [
            {
              label: localize("editor.recorded_media_player_draggable"),
              value: "draggable" satisfies RecordedMediaPlayerType,
            },
            {
              label: localize("editor.recorded_media_player_bottom_drawer"),
              value: "bottom_drawer" satisfies RecordedMediaPlayerType,
            },
            {
              label: localize("editor.recorded_media_player_video_overlay"),
              value: "video_overlay" satisfies RecordedMediaPlayerType,
            },
          ] satisfies readonly SegmentedControlOption[]
        }
        .value=${config?.recorded_media_player_type ?? "draggable"}
        @wzc-segmented-control-value=${options.onPlayerTypeChange}
      ></wzc-segmented-control>
      <span class="segmented-setting-description">
        ${localize("editor.recorded_media_player_phone_override")}
      </span>
    </div>
  `;
}

export function renderCameraOnlySettings(
  options: Pick<CommonSectionOptions, "config" | "localize"> & {
    readonly onConfigChange: (
      patch: Partial<
        Pick<
          CardConfig,
          | "camera_only_carousel"
          | "latest_ribbon_data"
          | "latest_ribbon_position"
          | "latest_ribbon_size"
          | "latest_ribbon_bounding_boxes"
        >
      >,
    ) => void;
  },
) {
  const { config, localize, onConfigChange } = options;
  const choices = [
    { value: "none", label: localize("editor.ptz_overlay_none") },
    { value: "overlay", label: localize("editor.ptz_overlay_overlay") },
    { value: "side_drawer", label: localize("editor.camera_only_side_drawer") },
    {
      value: "bottom_drawer",
      label: localize("editor.recorded_media_player_bottom_drawer"),
    },
  ] as const satisfies readonly SegmentedControlOption[];
  const ribbonChoices = [
    { value: "none", label: localize("editor.ptz_overlay_none") },
    { value: "above", label: localize("editor.latest_ribbon_above") },
    { value: "below", label: localize("editor.latest_ribbon_below") },
  ] as const;
  const ribbonData = [
    {
      value: "active_camera",
      label: localize("editor.latest_ribbon_active_camera"),
    },
    {
      value: "all_cameras",
      label: localize("editor.latest_ribbon_all_cameras"),
    },
  ] as const;
  const ribbonSizes = [
    { value: "small", label: localize("editor.latest_ribbon_small") },
    { value: "medium", label: localize("editor.latest_ribbon_medium") },
    { value: "large", label: localize("editor.latest_ribbon_large") },
  ] as const;
  const ribbonStyles = [
    { value: "focused", label: localize("editor.latest_ribbon_focused") },
    { value: "standard", label: localize("editor.latest_ribbon_standard") },
  ] as const;
  return html`${renderSegmentedSetting(
    "camera-only-carousel",
    localize("editor.camera_only_carousel"),
    localize,
    config?.camera_only_carousel ?? "overlay",
    ({ detail }) => {
      const choice = choices.find(({ value }) => value === detail.value);
      if (choice) onConfigChange({ camera_only_carousel: choice.value });
    },
    choices,
  )}
  ${renderEditorSettingsGroup(
    "latest-ribbon-heading",
    localize("editor.latest_ribbon_heading"),
    html`${renderSegmentedSetting(
      "latest-ribbon-data",
      localize("editor.latest_ribbon_data"),
      localize,
      config?.latest_ribbon_data ?? "all_cameras",
      ({ detail }) => {
        const choice = ribbonData.find(({ value }) => value === detail.value);
        if (choice) onConfigChange({ latest_ribbon_data: choice.value });
      },
      ribbonData,
    )}
    ${renderSegmentedSetting(
      "latest-ribbon-position",
      localize("editor.latest_ribbon_position"),
      localize,
      config?.latest_ribbon_position ?? "none",
      ({ detail }) => {
        const choice = ribbonChoices.find(
          ({ value }) => value === detail.value,
        );
        if (choice) onConfigChange({ latest_ribbon_position: choice.value });
      },
      ribbonChoices,
    )}
    ${renderSegmentedSetting(
      "latest-ribbon-size",
      localize("editor.latest_ribbon_size"),
      localize,
      config?.latest_ribbon_size ?? "medium",
      ({ detail }) => {
        const choice = ribbonSizes.find(({ value }) => value === detail.value);
        if (choice) onConfigChange({ latest_ribbon_size: choice.value });
      },
      ribbonSizes,
    )}
    ${renderSegmentedSetting(
      "latest-ribbon-style",
      localize("editor.latest_ribbon_style"),
      localize,
      config?.latest_ribbon_bounding_boxes === false ? "standard" : "focused",
      ({ detail }) => {
        const choice = ribbonStyles.find(({ value }) => value === detail.value);
        if (choice)
          onConfigChange({
            latest_ribbon_bounding_boxes: choice.value === "focused",
          });
      },
      ribbonStyles,
    )}`,
  )}`;
}

export function renderReviewSettings(options: ReviewSettingsOptions) {
  const { config, localize } = options;
  return html`
    <div class="review-settings-list">
      <wzc-number-stepper
        .label=${localize("editor.event_history_days")}
        .localize=${localize}
        .min=${MIN_EVENT_HISTORY_DAYS}
        .max=${MAX_EVENT_HISTORY_DAYS}
        .value=${config?.event_history_days ?? DEFAULT_EVENT_HISTORY_DAYS}
        @wzc-number-stepper-change=${options.onEventHistoryDaysChange}
      ></wzc-number-stepper>
      ${renderSegmentedSetting(
        "review-display",
        localize("editor.review_display"),
        localize,
        config?.review_display ?? "both",
        (event) =>
          options.onClassificationChange("review_display", event.detail.value),
        takeoverOptions(localize, true),
      )}
    </div>
    ${renderEditorSettingsGroup(
      "alert-detection-outlines-heading",
      localize("editor.alert_detection_outlines_heading"),
      html`${renderSegmentedSetting(
        "alert-detection-thumbnail-outline",
        localize("editor.alert_detection_thumbnail_outline"),
        localize,
        config?.alert_detection_thumbnail_outline ?? "both",
        (event) =>
          options.onClassificationChange(
            "alert_detection_thumbnail_outline",
            event.detail.value,
          ),
      )}
      ${renderSegmentedSetting(
        "alert-detection-highlight",
        localize("editor.alert_detection_highlight"),
        localize,
        config?.alert_detection_highlight ?? "both",
        options.onActivityHighlightModeChange,
        undefined,
        localize("editor.alert_detection_outline_description"),
      )}`,
    )}
    ${renderEditorSettingsGroup(
      "alert-detection-takeover-heading",
      localize("editor.alert_detection_takeover"),
      html`${renderSegmentedSetting(
        "alert-detection-takeover",
        localize("editor.alert_detection_takeover"),
        localize,
        config?.alert_detection_takeover ?? "both",
        options.onAlertTakeoverModeChange,
        takeoverOptions(localize),
        localize("editor.alert_detection_takeover_description"),
      )}
      ${renderBooleanOption(
        options,
        "start_alert_takeover_on",
        localize("editor.start_alert_takeover_on"),
        config?.start_alert_takeover_on === true,
      )}`,
    )}
    ${renderEditorSettingsGroup(
      "review-display-options-heading",
      localize("editor.review_display_options_heading"),
      html`<div class="review-settings-list">
        ${renderBooleanOption(
          options,
          "view_timelapse_on_thumbnail_hover",
          localize("editor.view_timelapse_on_thumbnail_hover"),
          config?.view_timelapse_on_thumbnail_hover !== false,
        )}
        ${renderBooleanOption(
          options,
          "display_object_badges",
          localize("editor.display_object_badges"),
          config?.display_object_badges !== false,
        )}
        ${renderBooleanOption(
          options,
          "display_event_type_badges",
          localize("editor.display_event_type_badges"),
          config?.display_event_type_badges !== false,
        )}
        ${renderBooleanOption(
          options,
          "display_zone",
          localize("editor.display_zone"),
          config?.display_zone !== false,
        )}
      </div>`,
    )}
  `;
}

export function renderLayoutSettings(options: CommonSectionOptions) {
  return staticHtml`
    <${heightSelectorTag}
      .hass=${options.hass}
      .config=${options.config}
      @value-changed=${options.onChange}
    ></${heightSelectorTag}>
  `;
}
