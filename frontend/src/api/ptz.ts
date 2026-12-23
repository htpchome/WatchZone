import { INTEGRATION_ID } from "../core/constants";
import type {
  HomeAssistantApi,
  HomeAssistantUnsubscribe,
} from "../core/home-assistant";

export type PtzDirection =
  | "down"
  | "left"
  | "right"
  | "up"
  | "zoom_in"
  | "zoom_out"
  | "focus_in"
  | "focus_out";
export type PtzProviderId = "home_assistant" | "frigate_go2rtc";

export interface PtzCapability {
  readonly supported: boolean;
  readonly pan: boolean;
  readonly tilt: boolean;
  /** Provider-reported zoom command support. */
  readonly zoom: boolean;
  readonly focus: boolean;
  readonly presets: readonly string[];
}

const CAPABILITY_COMMAND = `${INTEGRATION_ID}/ptz/capability`;
const MOVE_COMMAND = `${INTEGRATION_ID}/ptz/move`;
const PRESET_COMMAND = `${INTEGRATION_ID}/ptz/preset`;

export function getPtzCapability(
  api: HomeAssistantApi,
  provider: PtzProviderId,
  entityId: string,
): Promise<PtzCapability> {
  return api.callWS({
    type: CAPABILITY_COMMAND,
    provider,
    entity_id: entityId,
  });
}

export function startPtzMotion(
  api: HomeAssistantApi,
  provider: PtzProviderId,
  entityId: string,
  direction: PtzDirection,
  onFailure: () => void,
): Promise<HomeAssistantUnsubscribe> {
  return api.subscribeMessage<{ readonly type: "error" }>(
    () => onFailure(),
    { type: MOVE_COMMAND, provider, entity_id: entityId, direction },
    provider === "home_assistant" ? { resubscribe: false } : undefined,
  );
}

export function recallPtzPreset(
  api: HomeAssistantApi,
  provider: PtzProviderId,
  entityId: string,
  preset: string,
): Promise<void> {
  return api.callWS({
    type: PRESET_COMMAND,
    provider,
    entity_id: entityId,
    preset,
  });
}
