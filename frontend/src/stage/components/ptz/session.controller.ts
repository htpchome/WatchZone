import type { ReactiveController, ReactiveControllerHost } from "lit";

import type {
  PtzCapability,
  PtzDirection,
  PtzProviderId,
} from "../../../api/ptz";
import type { ActiveCameraSession } from "../../../core/camera-session";
import type { CameraSessionContext } from "../../camera-session-context";
import type {
  HomeAssistantApi,
  HomeAssistantUnsubscribe,
} from "../../../core/home-assistant";
import { PtzSourceResolver } from "../../../providers/ptz-source-resolver";
import type { PtzControlRotation } from "../../../core/config";

export interface PtzCameraSource {
  readonly entityId: string;
  readonly controlEntityId?: string;
  readonly provider: PtzProviderId;
  readonly opticalZoom?: boolean;
  readonly rotation?: PtzControlRotation;
}

interface PtzSessionCallbacks {
  readonly onFailure: (operation: "motion" | "preset") => void;
  readonly onStopped: () => void;
}

/** Owns capability resolution and the complete PTZ motion lifecycle. */
export class PtzSessionController implements ReactiveController {
  private _api?: HomeAssistantApi;
  private _camera?: ActiveCameraSession;
  private _cameraContext?: CameraSessionContext;
  private _capability?: PtzCapability;
  private _capabilityGeneration = 0;
  private _configuredSources: readonly PtzCameraSource[] = [];
  private _contextUnsubscribe?: () => void;
  private _motionGeneration = 0;
  private _motionUnsubscribe?: HomeAssistantUnsubscribe;
  private _pendingZoomFallback?: number;
  private _releaseOverlay?: () => void;
  private readonly _resolver = new PtzSourceResolver();
  private _source?: PtzCameraSource;

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _callbacks: PtzSessionCallbacks,
  ) {
    _host.addController(this);
  }

  public get camera(): ActiveCameraSession | undefined {
    return this._camera;
  }

  public get capability(): PtzCapability | undefined {
    return this._capability;
  }

  public supportsDirection(direction: PtzDirection): boolean {
    if (direction === "focus_in" || direction === "focus_out")
      return (
        this._source?.opticalZoom === true && this._capability?.focus === true
      );
    if (direction === "zoom_in" || direction === "zoom_out")
      return (
        this._source?.opticalZoom === true && this._capability?.zoom === true
      );
    const native = this._mapDirection(direction);
    return Boolean(
      native === "left" || native === "right"
        ? this._capability?.pan
        : this._capability?.tilt,
    );
  }

  private _mapDirection(direction: PtzDirection): PtzDirection {
    const directions: readonly PtzDirection[] = ["up", "left", "down", "right"];
    const index = directions.indexOf(direction);
    return index < 0
      ? direction
      : directions[(index + (this._source?.rotation ?? 0) / 90) % 4]!;
  }

  public configure(
    api: HomeAssistantApi | undefined,
    cameraContext: CameraSessionContext,
    sources: readonly PtzCameraSource[],
  ): void {
    const apiChanged = this._api?.identity !== api?.identity;
    this._api = api;
    this._configuredSources = sources;
    if (this._cameraContext === cameraContext) {
      this._syncCamera(cameraContext.session, apiChanged);
      return;
    }
    this._contextUnsubscribe?.();
    this._cameraContext = cameraContext;
    this._contextUnsubscribe = cameraContext.subscribe((camera) =>
      this._syncCamera(camera),
    );
  }

  public async start(
    direction: PtzDirection,
    holdInteraction = true,
  ): Promise<void> {
    const api = this._api;
    const camera = this._camera;
    const source = this._source;
    const zoom =
      direction === "zoom_in"
        ? "in"
        : direction === "zoom_out"
          ? "out"
          : undefined;
    if (!camera?.available) return;

    this._stopMotion(false);
    if (!api || !source || !this.supportsDirection(direction)) {
      if (zoom) camera.zoomDisplay?.(zoom);
      return;
    }
    const generation = ++this._motionGeneration;
    if (zoom) this._pendingZoomFallback = generation;
    this._releaseOverlay = holdInteraction ? camera.holdOverlay() : undefined;
    try {
      const unsubscribe = await this._resolver.start(
        api,
        source.provider,
        source.controlEntityId ?? source.entityId,
        this._mapDirection(direction),
        () => {
          if (generation !== this._motionGeneration) return;
          this.stop();
          this._callbacks.onFailure("motion");
        },
      );
      if (generation !== this._motionGeneration) {
        unsubscribe();
        return;
      }
      this._motionUnsubscribe = unsubscribe;
    } catch {
      if (generation === this._motionGeneration) this._releaseMotionOverlay();
      if (zoom && this._pendingZoomFallback === generation) {
        this._camera?.zoomDisplay?.(zoom);
      } else if (generation === this._motionGeneration) {
        this._callbacks.onFailure("motion");
      }
    } finally {
      if (this._pendingZoomFallback === generation)
        this._pendingZoomFallback = undefined;
    }
  }

  public async recallPreset(preset: string): Promise<void> {
    const api = this._api;
    const camera = this._camera;
    const source = this._source;
    if (
      !api ||
      !camera?.available ||
      !source ||
      !this._capability?.presets.includes(preset)
    ) {
      return;
    }

    this._stopMotion(true);
    const generation = this._motionGeneration;
    try {
      await this._resolver.recallPreset(
        api,
        source.provider,
        source.controlEntityId ?? source.entityId,
        preset,
      );
    } catch {
      if (generation === this._motionGeneration)
        this._callbacks.onFailure("preset");
    }
  }

  public stop(allowPendingZoomFallback = false): void {
    this._stopMotion(true, allowPendingZoomFallback);
  }

  private _stopMotion(notify: boolean, allowPendingZoomFallback = false): void {
    const wasMoving =
      this._motionUnsubscribe !== undefined ||
      this._releaseOverlay !== undefined;
    this._motionGeneration += 1;
    if (!allowPendingZoomFallback) this._pendingZoomFallback = undefined;
    this._motionUnsubscribe?.();
    this._motionUnsubscribe = undefined;
    this._releaseMotionOverlay();
    if (wasMoving && notify) this._callbacks.onStopped();
  }

  public hostConnected(): void {
    document.addEventListener("visibilitychange", this._handleVisibilityChange);
    window.addEventListener("blur", this._stopForLifecycle);
    window.addEventListener("freeze", this._stopForLifecycle);
    window.addEventListener("pagehide", this._stopForLifecycle);
  }

  public hostDisconnected(): void {
    document.removeEventListener(
      "visibilitychange",
      this._handleVisibilityChange,
    );
    window.removeEventListener("blur", this._stopForLifecycle);
    window.removeEventListener("freeze", this._stopForLifecycle);
    window.removeEventListener("pagehide", this._stopForLifecycle);
    this._contextUnsubscribe?.();
    this._contextUnsubscribe = undefined;
    this._cameraContext = undefined;
    this.stop();
  }

  private _syncCamera(
    camera: ActiveCameraSession | undefined,
    force = false,
  ): void {
    const source = camera
      ? this._configuredSources.find(
          ({ entityId }) => entityId === camera.entityId,
        )
      : undefined;
    if (
      !force &&
      camera?.entityId === this._camera?.entityId &&
      sameSource(source, this._source)
    ) {
      // Overlay visibility and callbacks are republished as a new session
      // object. Retain the resolved capability and active DOM presentation for
      // the same physical camera while refreshing those live callbacks.
      if (
        !camera?.available ||
        (source?.rotation ?? 0) !== (this._source?.rotation ?? 0) ||
        source?.opticalZoom !== this._source?.opticalZoom
      )
        this.stop();
      this._source = source;
      this._camera = camera;
      this._host.requestUpdate();
      return;
    }
    this.stop();
    this._camera = camera;
    this._source = source;
    this._capability = undefined;
    const generation = ++this._capabilityGeneration;
    this._host.requestUpdate();
    if (!camera || !source || !this._api) return;
    void this._resolver
      .capability(
        this._api,
        source.provider,
        source.controlEntityId ?? source.entityId,
      )
      .then((capability) => {
        if (generation !== this._capabilityGeneration) return;
        this._capability = capability;
        this._host.requestUpdate();
      })
      .catch(() => {
        if (generation !== this._capabilityGeneration) return;
        this._capability = undefined;
        this._host.requestUpdate();
      });
  }

  private _releaseMotionOverlay(): void {
    this._releaseOverlay?.();
    this._releaseOverlay = undefined;
  }

  private readonly _handleVisibilityChange = (): void => {
    if (document.visibilityState !== "visible") this.stop();
  };

  private readonly _stopForLifecycle = (): void => this.stop();
}

function sameSource(
  left: PtzCameraSource | undefined,
  right: PtzCameraSource | undefined,
): boolean {
  return (
    left?.entityId === right?.entityId &&
    left?.provider === right?.provider &&
    left?.controlEntityId === right?.controlEntityId
  );
}
