import type { ActiveCameraSession } from "../../../core/camera-session";
import { LIGHT_TAG } from "../../../core/constants";
import {
  LightControls,
  type LightControlInteraction,
} from "../../../ui/light-controls";
import type { CameraSessionContext } from "../../camera-session-context";
import { OverlayInteractionController } from "../../overlay-interaction.controller";
import type { CameraLightConfig } from "./index";

/** Adapts camera selection and overlay ownership to the shared light UI. */
export class LightControlComponent extends LightControls {
  public static properties = {
    ...LightControls.properties,
    cameras: { attribute: false },
    cameraSession: { attribute: false },
  };
  public cameras: readonly CameraLightConfig[] = [];
  public cameraSession?: CameraSessionContext;
  private _activeCamera?: ActiveCameraSession;
  private _cameraContext?: CameraSessionContext;
  private _unsubscribeCamera?: () => void;
  private readonly _overlay = new OverlayInteractionController(this);
  private readonly _interaction: LightControlInteraction = {
    reveal: () => this._overlay.reveal(),
    hold: () => this._activeCamera?.holdOverlay(),
    handlePointerEnter: this._overlay.handlePointerEnter,
    handlePointerLeave: this._overlay.handlePointerLeave,
    handleFocusIn: this._overlay.handleFocusIn,
    handleFocusOut: this._overlay.handleFocusOut,
  };

  protected willUpdate(changed: Map<PropertyKey, unknown>): void {
    this._bindCameraContext();
    const camera = this._activeCamera;
    const hiddenForRecording =
      this.presentation === "overlay" && camera?.recordedPlayback;
    this._overlay.configure(
      this.presentation === "overlay" && !hiddenForRecording
        ? camera
        : undefined,
    );
    this.interaction = this._interaction;
    const entityIds = new Set(
      camera?.lightEntityIds?.length
        ? camera.lightEntityIds
        : camera
          ? [camera.entityId]
          : [],
    );
    this.lights = hiddenForRecording
      ? []
      : [
          ...new Map(
            this.cameras
              .filter(({ cameraEntityId }) => entityIds.has(cameraEntityId))
              .flatMap(({ lights }) => lights)
              .map((light) => [light.entityId, light]),
          ).values(),
        ];
    this.visible = Boolean(camera?.overlayVisible);
    super.willUpdate(changed);
  }

  public disconnectedCallback(): void {
    this._unsubscribeCamera?.();
    this._unsubscribeCamera = undefined;
    this._cameraContext = undefined;
    super.disconnectedCallback();
  }

  private _bindCameraContext(): void {
    if (this._cameraContext === this.cameraSession) return;
    this._unsubscribeCamera?.();
    this._cameraContext = this.cameraSession;
    this._unsubscribeCamera = this.cameraSession?.subscribe((camera) => {
      if (camera?.entityId !== this._activeCamera?.entityId) {
        this._overlay.release();
        this.resetInteraction();
      }
      this._activeCamera = camera;
      this.requestUpdate();
    });
  }
}

if (!customElements.get(LIGHT_TAG))
  customElements.define(LIGHT_TAG, LightControlComponent);
declare global {
  interface HTMLElementTagNameMap {
    [LIGHT_TAG]: LightControlComponent;
  }
}
