import { html, nothing } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import {
  PTZ_CONTROL_ROTATIONS,
  type CameraActivitySensors,
  type CameraConfig,
} from "../core/config";
import {
  ACCORDION_TOGGLE_EVENT,
  ACCORDION_ITEM_TAG,
  ACCORDION_TAG,
  MAX_CAMERA_TITLE_LENGTH,
  MAX_LIGHTS_PER_CAMERA,
} from "../core/constants";
import type { HomeAssistant } from "../core/home-assistant";
import type { LocalizeFunction } from "../core/localization";
import { iconPath } from "../ui/icons";
import type { CameraCapabilityController } from "./camera-capability.controller";
import {
  ACTIVITY_SENSOR_HOLD_OPTIONS,
  DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS,
  normalizeActivitySensorHoldSeconds,
  normalizeCameraActivitySensors,
} from "../api/activity-updates";
import type { SegmentedControlValueDetail } from "../ui/segmented-control";
import { renderConfirmRemovalDialog } from "./confirm-removal-dialog";

export { requestRemoval } from "./confirm-removal-dialog";

interface ValueChangedEvent extends Event {
  readonly detail: { readonly value?: unknown };
}

interface CameraDialogOptions {
  readonly onElementsOpen: (event: Event) => void;
  readonly elementsSettings: unknown;
  readonly additionalCameraSettings: unknown;
  readonly additionalCameraSummary: string;
  readonly camera?: CameraConfig;
  readonly cameraEntityError: unknown;
  readonly cameraGroupNameInput: string;
  readonly cameraName: (entityId: string) => string;
  readonly cameraOptionsSummary: string;
  readonly cameraTitleInput: string;
  readonly canCommit: boolean;
  readonly capabilities?: CameraCapabilityController;
  readonly connectionName: string;
  readonly connectionSourceSelector: unknown;
  readonly editing: boolean;
  readonly frigateFallbackSelector: unknown;
  readonly hass?: HomeAssistant;
  readonly initialOpen: string;
  readonly lightSettings: unknown;
  readonly localize: LocalizeFunction;
  readonly onCameraEntityChange: (event: ValueChangedEvent) => void;
  readonly onCameraGroupNameInput: (event: Event) => void;
  readonly onCameraTitleInput: (event: Event) => void;
  readonly onActivitySensorsChange: (
    sensors: CameraActivitySensors | undefined,
  ) => void;
  readonly onCancel: (event: Event) => void;
  readonly onConnectionChange: (event: ValueChangedEvent) => void;
  readonly onFrigateFallbackChange: (event: ValueChangedEvent) => void;
  readonly onFrigateStreamChange: (event: ValueChangedEvent) => void;
  readonly onSave: (event: Event) => void;
  readonly onPtzEntityChange: (event: ValueChangedEvent) => void;
  readonly onPtzRotationChange: (event: Event) => void;
  readonly renderBoolean: (
    key:
      | "low_latency_hls"
      | "ptz_enabled"
      | "ptz_optical_zoom"
      | "start_live_unmuted_pc_tablet"
      | "start_live_unmuted_phone"
      | "two_way_talk_enabled",
    label: string,
    value: boolean,
    disabled?: boolean,
    description?: string,
  ) => unknown;
  readonly sharedLightsGroupName?: string;
  readonly streamSelector: unknown;
}

interface RemoveCameraDialogOptions {
  readonly cameraName: string;
  readonly localize: LocalizeFunction;
  readonly onCancel: (event?: Event) => void;
  readonly onConfirm: (event: Event) => void;
}

const CAMERA_SELECTOR = {
  entity: { filter: { domain: "camera" } },
} as const;
const ONVIF_CAMERA_SELECTOR = {
  entity: { filter: { domain: "camera", integration: "onvif" } },
} as const;
const ACTIVITY_SENSOR_SELECTOR = {
  entity: { filter: { domain: "binary_sensor" }, multiple: true },
} as const;
const accordionTag = unsafeStatic(ACCORDION_TAG);
const accordionItemTag = unsafeStatic(ACCORDION_ITEM_TAG);

export function renderCameraDialog(options: CameraDialogOptions) {
  const { camera, capabilities, localize } = options;
  const ptz = capabilities?.ptz;
  const activitySensors =
    camera?.activity_sensors === undefined
      ? undefined
      : normalizeCameraActivitySensors(camera.activity_sensors);
  return html`<dialog class="camera-editor-dialog" @cancel=${options.onCancel}>
    <form @submit=${options.onSave}>
      <header>
        <h2>
          ${
            options.editing
              ? localize("editor.edit_camera")
              : localize("editor.add_camera")
          }
        </h2>
        <ha-icon-button
          class="dialog-close"
          .label=${localize("editor.close_camera_editor")}
          .path=${iconPath("close")}
          @click=${options.onCancel}
        ></ha-icon-button>
      </header>
      <div class="camera-dialog-content">
        ${
          camera
            ? staticHtml`<${accordionTag}
                class="camera-dialog-accordion"
                .initialOpen=${options.initialOpen}
              >
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("editor.camera")}
                  item-key="camera"
                  pinned
                  summary-text=${
                    camera.title || options.cameraName(camera.entity_id)
                  }
                >
                  <div class="camera-section-fields">
                    <ha-selector
                      label=${localize("editor.camera")}
                      .hass=${options.hass}
                      .selector=${CAMERA_SELECTOR}
                      .value=${camera.entity_id}
                      .required=${true}
                      @value-changed=${options.onCameraEntityChange}
                    ></ha-selector>
                    ${options.cameraEntityError}
                    <div class="camera-title-field">
                      <ha-input
                        label=${localize("editor.camera_title")}
                        placeholder=${localize("editor.camera_title_placeholder")}
                        maxlength=${String(MAX_CAMERA_TITLE_LENGTH)}
                        .value=${options.cameraTitleInput}
                        @input=${options.onCameraTitleInput}
                      >
                        <span
                          class="character-count"
                          slot="end"
                          aria-live="polite"
                        >
                          ${options.cameraTitleInput.length}/${MAX_CAMERA_TITLE_LENGTH}
                        </span>
                      </ha-input>
                    </div>
                    ${
                      camera.additional_camera
                        ? html`<div class="camera-group-name-field">
                            <ha-input
                              label=${localize("editor.group_name")}
                              maxlength=${String(MAX_CAMERA_TITLE_LENGTH)}
                              .value=${options.cameraGroupNameInput}
                              @input=${options.onCameraGroupNameInput}
                            >
                              <span
                                class="character-count"
                                slot="end"
                                aria-live="polite"
                              >
                                ${options.cameraGroupNameInput.length}/${MAX_CAMERA_TITLE_LENGTH}
                              </span>
                            </ha-input>
                          </div>`
                        : nothing
                    }
                  </div>
                </${accordionItemTag}>
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("editor.connection_source")}
                  item-key="connection"
                  summary-text=${options.connectionName}
                >
                  <div class="camera-section-fields">
                    <h3>${localize("editor.connection_source")}</h3>
                    <ha-selector
                      label=${localize("editor.connection")}
                      .hass=${options.hass}
                      .selector=${options.connectionSourceSelector}
                      .value=${camera.connection}
                      .required=${true}
                      @value-changed=${options.onConnectionChange}
                    ></ha-selector>
                    ${
                      camera.connection === "home_assistant"
                        ? options.renderBoolean(
                            "low_latency_hls",
                            localize("editor.low_latency_hls"),
                            camera.low_latency_hls,
                            false,
                            localize("editor.low_latency_hls_description"),
                          )
                        : html`<ha-selector
                              data-camera-config-key="frigate_fallback"
                              label=${localize("editor.frigate_fallback")}
                              .hass=${options.hass}
                              .selector=${options.frigateFallbackSelector}
                              .value=${camera.frigate_fallback}
                              .required=${true}
                              @value-changed=${options.onFrigateFallbackChange}
                            ></ha-selector>
                            ${
                              camera.frigate_fallback === "hls"
                                ? options.renderBoolean(
                                    "low_latency_hls",
                                    localize("editor.low_latency_hls"),
                                    camera.low_latency_hls,
                                    false,
                                    localize(
                                      "editor.low_latency_hls_description",
                                    ),
                                  )
                                : nothing
                            }
                            ${options.streamSelector}`
                    }
                  </div>
                </${accordionItemTag}>
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("editor.additional_camera")}
                  item-key="additional-camera"
                  summary-text=${options.additionalCameraSummary}
                >
                  ${options.additionalCameraSettings}
                </${accordionItemTag}>
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("editor.lights")}
                  item-key="lights"
                  summary-text=${
                    options.sharedLightsGroupName
                      ? localize("editor.shared_with_group", {
                          group: options.sharedLightsGroupName,
                        })
                      : camera.lights.length
                        ? localize("editor.light_count", {
                            count: camera.lights.length,
                            maximum: MAX_LIGHTS_PER_CAMERA,
                          })
                        : localize("editor.not_configured")
                  }
                >
                  ${
                    options.sharedLightsGroupName
                      ? html`<p class="empty-camera-section">
                          ${localize("editor.shared_with_group", {
                            group: options.sharedLightsGroupName,
                          })}
                        </p>`
                      : options.lightSettings
                  }
                </${accordionItemTag}>
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("editor.options_controls")}
                  item-key="options"
                  summary-text=${options.cameraOptionsSummary}
                >
                  <div class="camera-section-fields camera-options-fields">
                    ${options.renderBoolean(
                      "start_live_unmuted_pc_tablet",
                      localize("editor.start_unmuted_pc_tablet"),
                      camera.start_live_unmuted_pc_tablet,
                      false,
                      localize("editor.start_unmuted_description"),
                    )}
                    ${options.renderBoolean(
                      "start_live_unmuted_phone",
                      localize("editor.start_unmuted_phone"),
                      camera.start_live_unmuted_phone,
                      false,
                      localize("editor.start_unmuted_description"),
                    )}
                    ${
                      options.sharedLightsGroupName
                        ? nothing
                        : html`${
                            !capabilities || capabilities.ptzPending
                              ? html`<p class="capability-notice" role="status">
                                  ${localize("editor.checking_ptz")}
                                </p>`
                              : capabilities.ptz?.supported
                                ? options.renderBoolean(
                                    "ptz_enabled",
                                    localize("editor.enable_ptz"),
                                    camera.ptz_enabled,
                                    false,
                                    localize("editor.ptz_available"),
                                  )
                                : html`<p class="capability-notice">
                                    ${localize("editor.ptz_unavailable")}
                                  </p>`
                          }
                          ${
                            camera.connection === "home_assistant" &&
                            (camera.ptz_entity ||
                              options.hass?.config?.components?.includes(
                                "onvif",
                              ))
                              ? html`<fieldset class="ptz-subsetting">
                                  <legend>
                                    ${localize("editor.ptz_entity")}
                                  </legend>
                                  <ha-selector
                                    .hass=${options.hass}
                                    .selector=${ONVIF_CAMERA_SELECTOR}
                                    .value=${camera.ptz_entity}
                                    .required=${false}
                                    @value-changed=${options.onPtzEntityChange}
                                  ></ha-selector>
                                  <small class="capability-status">
                                    ${localize("editor.ptz_entity_description")}
                                  </small>
                                </fieldset>`
                              : nothing
                          }
                          ${
                            ptz?.supported && camera.ptz_enabled
                              ? html`${
                                    ptz.zoom ||
                                    (camera.ptz_optical_zoom &&
                                      !(
                                        camera.connection ===
                                          "home_assistant" && camera.ptz_entity
                                      ))
                                      ? options.renderBoolean(
                                          "ptz_optical_zoom",
                                          localize("editor.ptz_optical_zoom"),
                                          camera.ptz_optical_zoom === true,
                                          false,
                                          localize(
                                            "editor.ptz_optical_zoom_description",
                                          ),
                                        )
                                      : nothing
                                  }
                                  <fieldset
                                    class="ptz-subsetting ptz-rotation-setting"
                                  >
                                    <legend>
                                      ${localize("editor.ptz_rotation")}
                                    </legend>
                                    <div class="editor-choices">
                                      ${PTZ_CONTROL_ROTATIONS.map(
                                        (rotation) =>
                                          html`<label
                                            class=${`editor-choice${camera.ptz_rotation === rotation ? " selected" : ""}`}
                                          >
                                            <input
                                              type="radio"
                                              name="ptz-rotation"
                                              value=${String(rotation)}
                                              .checked=${camera.ptz_rotation === rotation}
                                              @change=${options.onPtzRotationChange}
                                            />
                                            <strong>${rotation}°</strong>
                                          </label>`,
                                      )}
                                    </div>
                                    <small class="capability-status"
                                      >${localize("editor.ptz_rotation_description")}</small
                                    >
                                  </fieldset>`
                              : nothing
                          }
                          ${
                            !capabilities || capabilities.talkPending
                              ? html`<p class="capability-notice" role="status">
                                  ${localize("editor.checking_two_way_talk")}
                                </p>`
                              : capabilities.talk
                                ? options.renderBoolean(
                                    "two_way_talk_enabled",
                                    localize("editor.enable_two_way_talk"),
                                    camera.two_way_talk_enabled,
                                    false,
                                    localize("editor.two_way_talk_available"),
                                  )
                                : html`<p class="capability-notice">
                                    ${localize("editor.two_way_talk_unavailable")}
                                  </p>`
                          }`
                    }
                  </div>
                </${accordionItemTag}>
                ${
                  camera.connection === "home_assistant" &&
                  !capabilities?.frigateCameras?.includes(camera.entity_id)
                    ? staticHtml`
                  <${accordionItemTag}
                    density="compact"
                    heading=${localize("editor.activity_sensors")}
                    item-key="activity-sensors"
                  >
                    <div class="camera-section-fields">
                      <ha-selector
                        .hass=${options.hass}
                        .selector=${{ boolean: {} }}
                        .label=${localize("editor.activity_sensors_use_auto")}
                        .value=${!activitySensors}
                        @value-changed=${(event: ValueChangedEvent) => {
                          event.stopPropagation();
                          const automatic = event.detail.value === true;
                          if (automatic === !activitySensors) return;
                          options.onActivitySensorsChange(
                            automatic
                              ? undefined
                              : { alerts: [], detections: [] },
                          );
                        }}
                      ></ha-selector>
                      <small class="capability-status">${localize("editor.activity_sensors_description")}</small>
                      ${
                        activitySensors
                          ? (["alerts", "detections"] as const).map((kind) => {
                              const holdKey =
                                kind === "alerts"
                                  ? "alert_hold_seconds"
                                  : "detection_hold_seconds";
                              const holdLabel = localize(
                                `editor.activity_sensors_${holdKey}`,
                              );
                              return html` <ha-selector
                                  .hass=${options.hass}
                                  .selector=${ACTIVITY_SENSOR_SELECTOR}
                                  .label=${localize(`editor.activity_sensors_${kind}`)}
                                  .value=${activitySensors?.[kind]}
                                  .required=${false}
                                  @value-changed=${(
                                    event: ValueChangedEvent,
                                  ) => {
                                    event.stopPropagation();
                                    const current = activitySensors;
                                    if (!current) return;
                                    const value: string[] = Array.isArray(
                                      event.detail.value,
                                    )
                                      ? event.detail.value.slice(0, 64)
                                      : [];
                                    const other =
                                      kind === "alerts"
                                        ? "detections"
                                        : "alerts";
                                    options.onActivitySensorsChange({
                                      ...current,
                                      [kind]: value,
                                      [other]: current[other].filter(
                                        (entityId) => !value.includes(entityId),
                                      ),
                                    });
                                  }}
                                ></ha-selector>
                                <div class="segmented-setting">
                                  <span class="segmented-setting-label"
                                    >${holdLabel}</span
                                  >
                                  <wzc-segmented-control
                                    class="editor-segmented-control"
                                    data-setting=${holdKey}
                                    appearance="compact"
                                    mode="radio"
                                    .label=${holdLabel}
                                    .options=${ACTIVITY_SENSOR_HOLD_OPTIONS.map(
                                      (seconds) => ({
                                        label: localize(
                                          "editor.slide_advance_seconds",
                                          { seconds },
                                        ),
                                        value: String(seconds),
                                      }),
                                    )}
                                    .value=${String(activitySensors[holdKey] ?? DEFAULT_ACTIVITY_SENSOR_HOLD_SECONDS)}
                                    @wzc-segmented-control-value=${(
                                      event: CustomEvent<SegmentedControlValueDetail>,
                                    ) => {
                                      event.stopPropagation();
                                      options.onActivitySensorsChange(
                                        normalizeCameraActivitySensors({
                                          ...activitySensors,
                                          [holdKey]:
                                            normalizeActivitySensorHoldSeconds(
                                              Number(event.detail.value),
                                            ),
                                        }),
                                      );
                                    }}
                                  ></wzc-segmented-control>
                                </div>`;
                            })
                          : nothing
                      }
                    </div>
                  </${accordionItemTag}>`
                    : nothing
                }
                <${accordionItemTag}
                  density="compact"
                  heading=${localize("elements.heading")}
                  item-key="home-assistant-elements"
                  @${unsafeStatic(ACCORDION_TOGGLE_EVENT)}=${options.onElementsOpen}
                >${options.elementsSettings}</${accordionItemTag}>
              </${accordionTag}>`
            : nothing
        }
      </div>
      <footer>
        <ha-button
          appearance="plain"
          variant="brand"
          size="m"
          type="button"
          @click=${options.onCancel}
        >
          ${localize("common.cancel")}
        </ha-button>
        <ha-button
          appearance="accent"
          variant="brand"
          size="m"
          type="button"
          .disabled=${!options.canCommit}
          @click=${options.onSave}
        >
          ${
            options.editing ? localize("common.update") : localize("common.add")
          }
        </ha-button>
      </footer>
    </form>
    ${camera ? renderConfirmRemovalDialog(localize) : nothing}
  </dialog>`;
}

export function renderRemoveCameraDialog(options: RemoveCameraDialogOptions) {
  return html`<dialog class="remove-camera-dialog" @cancel=${options.onCancel}>
    <form @submit=${options.onConfirm}>
      <header>
        <h2>${options.localize("editor.remove_camera_question")}</h2>
      </header>
      <div class="remove-camera-content">
        ${options.localize("editor.remove_camera_description", {
          name: options.cameraName,
        })}
      </div>
      <footer>
        <ha-button
          appearance="plain"
          variant="neutral"
          size="m"
          type="button"
          @click=${options.onCancel}
        >
          ${options.localize("common.cancel")}
        </ha-button>
        <ha-button
          appearance="accent"
          variant="danger"
          size="m"
          type="button"
          @click=${options.onConfirm}
        >
          ${options.localize("common.remove")}
        </ha-button>
      </footer>
    </form>
  </dialog>`;
}
