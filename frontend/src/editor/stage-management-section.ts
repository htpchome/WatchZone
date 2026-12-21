import { html } from "lit";

import type { CardConfig } from "../core/config";
import type { LocalizeFunction } from "../core/localization";
import {
  DEFAULT_FULL_STAGE_ID,
  DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID,
  DEFAULT_LANDSCAPE_STAGE_ID,
  DEFAULT_MOBILE_FULL_STAGE_ID,
  MOBILE_CAMERA_SWITCHER_STAGE_ID,
  type AvailableStageType,
  type ConfiguredStageFlow,
} from "../core/stage";
import { builtInStageOptions } from "../stage/built-in-stages/catalog";

const stageThumbnails: Readonly<Record<string, string | undefined>> = {
  [DEFAULT_FULL_STAGE_ID]: new URL(
    "./stage-thumbnails/default-128.svg?no-inline",
    import.meta.url,
  ).href,
  [DEFAULT_MOBILE_FULL_STAGE_ID]: new URL(
    "./stage-thumbnails/mobile-1-128.svg?no-inline",
    import.meta.url,
  ).href,
  [MOBILE_CAMERA_SWITCHER_STAGE_ID]: new URL(
    "./stage-thumbnails/mobile-2-128.svg?no-inline",
    import.meta.url,
  ).href,
  [DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID]: new URL(
    "./stage-thumbnails/wide-view-extended-128.svg?no-inline",
    import.meta.url,
  ).href,
  [DEFAULT_LANDSCAPE_STAGE_ID]: new URL(
    "./stage-thumbnails/wide-view-128.svg?no-inline",
    import.meta.url,
  ).href,
};

interface StageManagementOptions {
  readonly config?: CardConfig;
  readonly localize: LocalizeFunction;
  readonly onStageLayoutChange: (event: Event) => void;
  readonly onStageTypeChange: (event: Event) => void;
}

function renderStageTypeOption(
  options: StageManagementOptions,
  value: AvailableStageType,
  label: string,
  description: string,
  selected: AvailableStageType,
) {
  return html`<label
    class=${`stage-type-option${selected === value ? " selected" : ""}`}
  >
    <input
      type="radio"
      name="stage-type"
      value=${value}
      .checked=${selected === value}
      @change=${options.onStageTypeChange}
    />
    <span class="stage-type-copy">
      <strong>${label}</strong>
      <small>${description}</small>
    </span>
  </label>`;
}

function renderStageLayoutOptions(
  options: StageManagementOptions,
  profile: keyof ConfiguredStageFlow,
  heading: string,
  stageType: AvailableStageType,
) {
  const selected = options.config?.stage_flow[profile][0];
  const name = `stage-layout-${profile}`;
  return html`<fieldset
    class="stage-layout-setting"
    data-stage-profile=${profile}
  >
    <legend>${heading}</legend>
    <div class="stage-layout-options">
      ${builtInStageOptions(stageType, profile).map((stage) => {
        const thumbnail = stageThumbnails[stage.id];
        return html`<label
          class=${`stage-layout-option${
            selected === stage.id ? " selected" : ""
          }`}
        >
          <input
            type="radio"
            name=${name}
            data-stage-profile=${profile}
            value=${stage.id}
            .checked=${selected === stage.id}
            @change=${options.onStageLayoutChange}
          />
          <span
            >${
              stage.name === "Default"
                ? options.localize("editor.default_stage_layout")
                : stage.id === DEFAULT_LANDSCAPE_STAGE_ID
                  ? options.localize("editor.landscape_stage_layout")
                  : stage.id === DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID
                    ? options.localize("editor.landscape_extended_stage_layout")
                    : stage.id === MOBILE_CAMERA_SWITCHER_STAGE_ID
                      ? options.localize("editor.camera_switcher_stage_layout")
                      : stage.name
            }</span
          >
          ${
            thumbnail
              ? html`<img
                  class="stage-layout-thumbnail"
                  src=${thumbnail}
                  alt=""
                />`
              : null
          }
        </label>`;
      })}
      <label class="stage-layout-option disabled">
        <input type="radio" name=${name} disabled />
        <span>${options.localize("editor.future_stage_layout")}</span>
      </label>
    </div>
  </fieldset>`;
}

export function renderStageManagement(options: StageManagementOptions) {
  const { localize } = options;
  const stageType = options.config?.stage_type ?? "full";
  return html`
    <fieldset class="stage-type-setting">
      <legend>${localize("editor.stage_type")}</legend>
      <div class="stage-type-options">
        ${renderStageTypeOption(
          options,
          "minimal_camera_only",
          localize("editor.minimal_camera_stage"),
          localize("editor.minimal_camera_stage_description"),
          stageType,
        )}
        ${renderStageTypeOption(
          options,
          "camera_only",
          localize("editor.camera_only_stage"),
          localize("editor.camera_only_stage_description"),
          stageType,
        )}
        ${renderStageTypeOption(
          options,
          "full",
          localize("editor.full_stage"),
          localize("editor.full_stage_description"),
          stageType,
        )}
      </div>
    </fieldset>
    ${
      stageType === "full"
        ? renderStageLayoutOptions(
            options,
            "default",
            localize("editor.stage_layout"),
            stageType,
          )
        : null
    }
    ${
      stageType === "full"
        ? renderStageLayoutOptions(
            options,
            "phone",
            localize("editor.mobile_stage_layout"),
            stageType,
          )
        : null
    }
  `;
}
