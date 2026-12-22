import { html, nothing } from "lit";

import type { CardConfig } from "../core/config";
import type { LocalizeFunction, TranslationKey } from "../core/localization";
import {
  DEFAULT_FULL_STAGE_ID,
  DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID,
  DEFAULT_LANDSCAPE_STAGE_ID,
  DEFAULT_MOBILE_FULL_STAGE_ID,
  MOBILE_CAMERA_SWITCHER_STAGE_ID,
  isReversibleStageLayout,
  type AvailableStageType,
  type ConfiguredStageFlow,
} from "../core/stage";
import { builtInStageOptions } from "../stage/built-in-stages/catalog";
import { renderIcon } from "../ui/icons";
import { renderControlTooltip } from "../ui/tooltip";

import defaultThumbnail from "./stage-thumbnails/default-106.svg?no-inline";
import mobileDefaultPortrait from "./stage-thumbnails/mobile-1-106.svg?no-inline";
import mobileDefaultLandscape from "./stage-thumbnails/mobile-1-106-landscape.svg?no-inline";
import mobileTopBarPortrait from "./stage-thumbnails/mobile-2-106.svg?no-inline";
import mobileTopBarLandscape from "./stage-thumbnails/mobile-2-106-landscape.svg?no-inline";
import wideThumbnail from "./stage-thumbnails/wide-view-106.svg?no-inline";
import wideExtendedThumbnail from "./stage-thumbnails/wide-view-extended-106.svg?no-inline";

const stageThumbnails: Readonly<Record<string, readonly string[]>> = {
  [DEFAULT_FULL_STAGE_ID]: [defaultThumbnail],
  [DEFAULT_MOBILE_FULL_STAGE_ID]: [
    mobileDefaultPortrait,
    mobileDefaultLandscape,
  ],
  [MOBILE_CAMERA_SWITCHER_STAGE_ID]: [
    mobileTopBarPortrait,
    mobileTopBarLandscape,
  ],
  [DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID]: [wideExtendedThumbnail],
  [DEFAULT_LANDSCAPE_STAGE_ID]: [wideThumbnail],
};

const stageSummaries: Readonly<
  Partial<Record<string, readonly TranslationKey[]>>
> = {
  [DEFAULT_FULL_STAGE_ID]: [
    "editor.stage_summary_standard",
    "editor.stage_summary_best_sections",
    "editor.stage_summary_works_sidebar",
    "editor.stage_summary_works_masonry",
    "editor.stage_summary_works_bubble_card",
  ],
  [DEFAULT_LANDSCAPE_STAGE_ID]: [
    "editor.stage_summary_wide",
    "editor.stage_summary_preview_bottom",
    "editor.stage_summary_best_panel_or_sections",
    "editor.stage_summary_good_sidebar",
  ],
  [DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID]: [
    "editor.stage_summary_wide",
    "editor.stage_summary_preview_side",
    "editor.stage_summary_best_panel_or_sections",
    "editor.stage_summary_good_sidebar",
  ],
};

interface StageManagementOptions {
  readonly config?: CardConfig;
  readonly localize: LocalizeFunction;
  readonly onStageLayoutChange: (event: Event) => void;
  readonly onStageLayoutReverse: (event: Event) => void;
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
        const thumbnails = stageThumbnails[stage.id];
        const label =
          stage.name === "Default"
            ? options.localize("editor.default_stage_layout")
            : stage.id === DEFAULT_LANDSCAPE_STAGE_ID
              ? options.localize("editor.landscape_stage_layout")
              : stage.id === DEFAULT_LANDSCAPE_EXTENDED_STAGE_ID
                ? options.localize("editor.landscape_extended_stage_layout")
                : stage.id === MOBILE_CAMERA_SWITCHER_STAGE_ID
                  ? options.localize("editor.camera_switcher_stage_layout")
                  : stage.name;
        const summary = stageSummaries[stage.id]?.map((key) =>
          options.localize(key),
        );
        const infoId = `stage-layout-info-${stage.id}`;
        const reversible = isReversibleStageLayout(stage.id);
        const reversed =
          options.config?.reversed_stage_layouts?.includes(stage.id) ?? false;
        return html`<div
          class=${`stage-layout-option${
            selected === stage.id ? " selected" : ""
          }`}
        >
          <label class="stage-layout-choice">
            <input
              type="radio"
              name=${name}
              data-stage-profile=${profile}
              value=${stage.id}
              .checked=${selected === stage.id}
              @change=${options.onStageLayoutChange}
            />
            <span>${label}</span>
            ${
              thumbnails
                ? html`<span class="stage-layout-thumbnails">
                    ${thumbnails.map(
                      (src) =>
                        html`<img
                          class="stage-layout-thumbnail"
                          ?data-reversed=${reversed}
                          src=${src}
                          alt=""
                        />`,
                    )}
                  </span>`
                : nothing
            }
          </label>
          ${
            summary
              ? html`<button
                    class="stage-layout-info"
                    id=${infoId}
                    type="button"
                    aria-label=${options.localize("editor.stage_layout_info", {
                      layout: label,
                    })}
                    aria-description=${summary.join(". ")}
                  >
                    ${renderIcon("informationOutline")}
                  </button>
                  ${renderControlTooltip(
                    infoId,
                    html`<ul class="stage-layout-summary">
                      ${summary.map((line) => html`<li>${line}</li>`)}
                    </ul>`,
                  )}`
              : nothing
          }
          ${
            reversible
              ? html`<label class="stage-layout-reverse">
                  <input
                    type="checkbox"
                    value=${stage.id}
                    .checked=${reversed}
                    aria-label=${options.localize(
                      "editor.reverse_stage_layout",
                      {
                        layout: label,
                      },
                    )}
                    @change=${options.onStageLayoutReverse}
                  />
                  <span>${options.localize("editor.reverse_layout")}</span>
                </label>`
              : null
          }
        </div>`;
      })}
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
