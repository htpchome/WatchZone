import type { HomeAssistantApi } from "../core/home-assistant";
import { INTEGRATION_ID } from "../core/constants";

export interface CameraRuntimeSnapshot {
  readonly available: boolean;
  /** Confirmed absent from HA state and registry after HA has started. */
  readonly missing?: boolean;
  /** Disabled in the camera provider's configuration. */
  readonly disabled?: boolean;
  readonly entity_id: string;
  readonly provider: string | null;
  readonly resume_at: string | null;
  readonly supported: boolean;
  readonly suspended: boolean;
  readonly recording_supported?: boolean;
  readonly recording?: boolean;
  readonly recording_available?: boolean;
  /** Provider event identifier returned only for newly created recordings. */
  readonly recording_id?: string | null;
  readonly recording_ends_at?: string | null;
}

export function subscribeCameraRuntime(
  api: HomeAssistantApi,
  entityId: string,
  callback: (snapshot: CameraRuntimeSnapshot) => void,
): Promise<() => void> {
  return api.subscribeMessage(
    callback,
    {
      type: `${INTEGRATION_ID}/camera/runtime/subscribe`,
      entity_id: entityId,
    },
    { resubscribe: false },
  );
}

export function setCameraSuspended(
  api: HomeAssistantApi,
  entityId: string,
  suspended: boolean,
  resumeAfterSeconds?: number,
): Promise<CameraRuntimeSnapshot> {
  return api.callWS<CameraRuntimeSnapshot>({
    type: `${INTEGRATION_ID}/camera/runtime/set`,
    entity_id: entityId,
    suspended,
    ...(resumeAfterSeconds === undefined
      ? {}
      : { resume_after_seconds: resumeAfterSeconds }),
  });
}

export function setCameraRecording(
  api: HomeAssistantApi,
  entityId: string,
  recording: boolean,
  durationSeconds?: number,
): Promise<CameraRuntimeSnapshot> {
  return api.callWS<CameraRuntimeSnapshot>({
    type: `${INTEGRATION_ID}/camera/recording/set`,
    entity_id: entityId,
    recording,
    ...(durationSeconds === undefined
      ? {}
      : { duration_seconds: durationSeconds }),
  });
}
