import type { CameraConfig, LiveConnectionType } from "../core/config";
import type { HomeAssistantApi } from "../core/home-assistant";
import { PtzSourceResolver } from "./ptz-source-resolver";
import { TalkSourceResolver } from "./talk-source-resolver";

export type CameraDefaults = Pick<
  CameraConfig,
  "connection" | "ptz_enabled" | "two_way_talk_enabled"
>;

const ptzResolver = new PtzSourceResolver();
const talkResolver = new TalkSourceResolver();

export async function discoverFrigateCameras(
  api: HomeAssistantApi,
): Promise<readonly string[] | undefined> {
  try {
    const { entities } = await api.callWS<{
      entities: readonly { ei: string; pl: string }[];
    }>({
      // Older HA releases accept only the command type.
      type: "config/entity_registry/list_for_display",
    });
    return entities
      .filter(({ ei, pl }) => pl === "frigate" && ei.startsWith("camera."))
      .map(({ ei }) => ei)
      .sort();
  } catch {
    return undefined;
  }
}

export async function resolveCameraDefaults(
  api: HomeAssistantApi,
  entityId: string,
  connection: LiveConnectionType,
): Promise<CameraDefaults> {
  const [talk, ptz] = await Promise.all([
    talkResolver.supports(api, connection, entityId).catch(() => false),
    ptzResolver.capability(api, connection, entityId).catch(() => undefined),
  ]);
  return {
    connection,
    ptz_enabled: ptz?.supported === true,
    two_way_talk_enabled: talk,
  };
}
