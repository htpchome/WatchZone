import { html, nothing, LitElement, type PropertyValues } from "lit";
import { html as staticHtml, unsafeStatic } from "lit/static-html.js";
import "../ui/carousel-frame";
import {
  CAROUSEL_FRAME_TAG,
  CAMERA_ELEMENTS_PREVIEW_TAG,
  CAMERA_MODULE_TYPE,
  CAMERA_MINIMAL_MODULE_TYPE,
} from "../core/constants";
import type { CameraConfig, CardConfig } from "../core/config";
import {
  createHomeAssistantApi,
  isHomeAssistant,
  type HomeAssistant,
} from "../core/home-assistant";
import { englishLocalize, type LocalizeFunction } from "../core/localization";
import { createBuiltInStageSet } from "../stage/built-in-stages/catalog";
import { LayoutRuntime } from "../stage/layout-runtime";
import type { StageContainerNode, StageDesignDocument } from "../stage/layout";
import { cameraElementsPreviewStyles } from "./home-assistant-elements-preview.styles";

/** The real camera composition, with snapshot media and inert controls; no activity modules. */
class CameraElementsPreview extends LitElement {
  static properties = {
    hass: { attribute: false },
    camera: { attribute: false },
    cardConfig: { attribute: false },
    localize: { attribute: false },
  };
  static styles = cameraElementsPreviewStyles;
  hass?: HomeAssistant;
  camera?: CameraConfig;
  cardConfig?: CardConfig;
  localize: LocalizeFunction = englishLocalize;
  /** Keeps normal camera deep-link handling out of this inert editor surface. */
  readonly preview = true;
  private readonly _layout = new LayoutRuntime(this);
  private _configKey?: string;
  protected willUpdate(changed: PropertyValues) {
    if (changed.has("camera") || changed.has("cardConfig")) {
      if (this.camera && this.cardConfig) {
        // Editing a lens is intentionally single-camera; don't render its grouped sibling or elements twice.
        const camera = {
          ...this.camera,
          additional_camera: undefined,
          home_assistant_elements: undefined,
        };
        const config = {
          ...this.cardConfig,
          start_alert_takeover_on: false,
          cameras: [
            camera,
            ...this.cardConfig.cameras
              .filter((item) => item.entity_id !== camera.entity_id)
              .map((item) => ({
                ...item,
                additional_camera: undefined,
                home_assistant_elements: undefined,
              })),
          ],
        };
        const key = JSON.stringify(config);
        if (key !== this._configKey) {
          this._configKey = key;
          const { designs, flow } = createBuiltInStageSet(config);
          const previews = designs
            .filter((design) =>
              Object.values(design.variants).some(
                (variant) =>
                  variant && this._cameraRoot(variant.root).children.length > 0,
              ),
            )
            .map((design) => ({
              ...design,
              variants: Object.fromEntries(
                Object.entries(design.variants).map(([name, variant]) => [
                  name,
                  variant && {
                    ...variant,
                    root: this._cameraRoot(variant.root),
                  },
                ]),
              ),
            })) as StageDesignDocument[];
          const ids = new Set(previews.map((design) => design.id));
          this._layout.setStageSet(previews, {
            ...flow,
            default: flow.default.filter((id) => ids.has(id)),
            phone: flow.phone.filter((id) => ids.has(id)),
          });
          this._layout.setLayoutProfile({
            variantName: "default",
            presentation: "regular",
          });
        }
      }
    }
    this._layout.setRuntime(
      this.hass,
      isHomeAssistant(this.hass)
        ? createHomeAssistantApi(this.hass)
        : undefined,
      this.localize,
      true,
      true,
    );
  }
  private _cameraRoot(root: StageContainerNode): StageContainerNode {
    return {
      ...root,
      rows: ["fraction"],
      children: root.children.flatMap((item) => {
        const node =
          item.node.kind === "container"
            ? this._cameraRoot(item.node)
            : item.node;
        const keep =
          node.kind === "container"
            ? node.children.length > 0
            : node.kind === "module" &&
              (node.moduleType === CAMERA_MODULE_TYPE ||
                node.moduleType === CAMERA_MINIMAL_MODULE_TYPE);
        return keep
          ? [{ ...item, node, grid: { ...item.grid, row: 1, rowSpan: 1 } }]
          : [];
      }),
    };
  }
  protected render() {
    return html`${this._layout.render()}${this.cardConfig?.stage_type === "camera_only" ? staticHtml`<${unsafeStatic(CAROUSEL_FRAME_TAG)} class="carousel-guide" .handleVisible=${true} .openLabel=${this.localize("carousel.open")}></${unsafeStatic(CAROUSEL_FRAME_TAG)}>` : nothing}`;
  }
}
if (!customElements.get(CAMERA_ELEMENTS_PREVIEW_TAG))
  customElements.define(CAMERA_ELEMENTS_PREVIEW_TAG, CameraElementsPreview);
