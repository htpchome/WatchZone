import { html, nothing } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";

import { cameraPresentationItems } from "../core/camera-groups";
import type { CameraConfig, CardConfig } from "../core/config";
import {
  MAX_CAMERAS,
  SORTABLE_LIST_TAG,
  SORTABLE_TILE_TAG,
} from "../core/constants";
import type { LocalizeFunction } from "../core/localization";
import { localizeAdditionalCatalog } from "../core/localization";
import type { HomeAssistant } from "../core/home-assistant";
import discoveryEnglish from "../locales/editor/camera-discovery-en.json";
import type { FrigateImportProgress } from "./camera-capability.controller";
import { renderIcon } from "../ui/icons";
import { EDITOR_FRIGATE_IMPORT_TAG } from "./frigate-camera-import";

interface CameraSettingsOptions {
  readonly cameraName: (entityId: string) => string;
  readonly cameraDisplayName: (camera: CameraConfig) => string;
  readonly cameraSummary: (camera: CameraConfig) => string;
  readonly config?: CardConfig;
  readonly entities?: HomeAssistant["states"];
  readonly frigateIds?: readonly string[];
  readonly language?: string;
  readonly frigateProgress?: FrigateImportProgress;
  readonly localize: LocalizeFunction;
  readonly onAddCamera: () => void;
  readonly onAddFrigateCameras: (ids: readonly string[]) => void;
  readonly onEditAdditionalCamera: (event: Event) => void;
  readonly onEditCamera: (event: Event) => void;
  readonly onRequestRemoveCamera: (event: Event) => void;
}

const frigateImportTag = unsafeStatic(EDITOR_FRIGATE_IMPORT_TAG);
const sortableListTag = unsafeStatic(SORTABLE_LIST_TAG);
const sortableTileTag = unsafeStatic(SORTABLE_TILE_TAG);

export function renderCameraSettings(options: CameraSettingsOptions) {
  const { config, localize } = options;
  const cameras = config?.cameras ?? [];
  const t = localizeAdditionalCatalog(discoveryEnglish, options.language);
  const missing = (id: string) =>
    Boolean(options.entities && !options.entities[id]);
  const missingMessage = (id: string) => html`
    <small class="missing-camera-message">
      ${t("editor.camera_tile_unknown_entity", { entity: id })}
    </small>
  `;
  const frigateIds = options.frigateIds ?? [];
  const unconfigured = frigateIds.filter(
    (id) => !cameras.some((camera) => camera.entity_id === id),
  );
  const presentationItems = cameraPresentationItems(cameras);
  const secondaryCameras = cameras.flatMap((camera) => {
    const owner = cameras.find(
      ({ additional_camera: group }) => group?.entity_id === camera.entity_id,
    );
    return owner ? [{ camera, owner }] : [];
  });
  return staticHtml`${config?.stage_type === "minimal_camera_only" ? html`<p class="editor-guidance">${localize("editor.minimal_camera_first_only")}</p>` : null}<div class="camera-list-heading">
      <strong>${localize("editor.cameras")}</strong>
      <span>${localize("editor.camera_count", {
        count: cameras.length,
        maximum: MAX_CAMERAS,
      })}</span>
    </div>
    <${sortableListTag}
      data-sortable-scope="cameras"
      aria-label=${localize("editor.configured_cameras")}
    >
      ${repeat(
        presentationItems,
        (item) => item.id,
        (item) => {
          const camera = item.cameras[0];
          const index = cameras.indexOf(camera);
          const displayName = options.cameraDisplayName(camera);
          const missingCameras = item.cameras.filter(({ entity_id }) =>
            missing(entity_id),
          );
          return staticHtml`<${sortableTileTag}
          item-key=${camera.entity_id}
          ?data-missing-camera=${missingCameras.length > 0}
          .localize=${localize}
        >
          <div class="camera-tile-copy">
            <span>${displayName}</span>
            <small>${options.cameraSummary(camera)}</small>
            ${missingCameras.map(({ entity_id }) => missingMessage(entity_id))}
          </div>
          <button
            slot="actions"
            class="tile-action"
            type="button"
            title=${localize("editor.edit_camera")}
            aria-label=${localize("editor.edit_camera_named", {
              name: displayName,
            })}
            data-camera-index=${String(index)}
            @click=${options.onEditCamera}
          >
            ${renderIcon("edit")}
          </button>
          <button
            slot="actions"
            class="tile-action"
            type="button"
            title=${localize("editor.remove_camera")}
            aria-label=${localize("editor.remove_camera_named", {
              name: displayName,
            })}
            data-camera-index=${String(index)}
            @click=${options.onRequestRemoveCamera}
          >
            ${renderIcon("remove")}
          </button>
        </${sortableTileTag}>`;
        },
      )}
    </${sortableListTag}>
    ${
      secondaryCameras.length > 0
        ? html`<div class="secondary-camera-list">
            <strong class="secondary-camera-heading">
              ${localize("editor.additional_camera")}
            </strong>
            ${secondaryCameras.map(({ camera, owner }) => {
              const name = camera.title || options.cameraName(camera.entity_id);
              const group =
                owner.group_name || options.cameraName(owner.entity_id);
              const ownerIndex = cameras.indexOf(owner);
              return html`<div
                class="secondary-camera-tile"
                ?data-missing-camera=${missing(camera.entity_id)}
              >
                <div class="camera-tile-copy">
                  <span class="secondary-camera-copy"
                    >${name} ·
                    ${localize("editor.grouped_with", { group })}</span
                  >
                  ${missing(camera.entity_id) ? missingMessage(camera.entity_id) : nothing}
                </div>
                <button
                  class="tile-action"
                  type="button"
                  title=${localize("editor.edit_camera")}
                  aria-label=${localize("editor.edit_camera_named", { name })}
                  data-camera-index=${String(ownerIndex)}
                  @click=${options.onEditAdditionalCamera}
                >
                  ${renderIcon("edit")}
                </button>
              </div>`;
            })}
          </div>`
        : null
    }
    <div class="camera-list-actions">
      <ha-button
        class="add-camera"
        appearance="accent"
        variant="brand"
        size="s"
        .disabled=${cameras.length >= MAX_CAMERAS || Boolean(options.frigateProgress)}
        @click=${options.onAddCamera}
      >
        ${localize("editor.add_camera")}
      </ha-button>
    </div>
    ${
      frigateIds.length
        ? staticHtml`
      <${frigateImportTag}
        .total=${frigateIds.length}
        .available=${unconfigured.map((id) => ({ id, label: options.cameraName(id) }))}
        .room=${MAX_CAMERAS - cameras.length}
        .language=${options.language}
        .progress=${options.frigateProgress}
        .addCameras=${options.onAddFrigateCameras}
      ></${frigateImportTag}>
    `
        : null
    }`;
}
