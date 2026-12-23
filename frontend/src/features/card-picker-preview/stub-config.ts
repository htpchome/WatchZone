import type { CameraConfig } from "../../core/config";
import {
  createHomeAssistantApi,
  isHomeAssistant,
  type HomeAssistant,
} from "../../core/home-assistant";
import {
  discoverFrigateCameras,
  resolveCameraDefaults,
  type CameraDefaults,
} from "../../providers/camera-setup-resolver";

const CAMERA_CANDIDATES = [
  "doorbell",
  "door bell",
  "front door",
  "frontdoor",
  "front-door",
  "front_door",
  "driveway",
  "porch",
  "camera1",
] as const;

const LOCALIZED_CAMERA_CANDIDATES: Readonly<Record<string, readonly string[]>> =
  {
    ca: ["timbre", "porta principal", "entrada", "porxo", "càmera 1"],
    de: ["türklingel", "haustür", "einfahrt", "veranda", "kamera 1"],
    el: ["κουδούνι", "μπροστινή πόρτα", "είσοδος", "βεράντα", "κάμερα 1"],
    es: ["timbre", "puerta principal", "entrada", "porche", "cámara 1"],
    fr: ["sonnette", "porte d'entrée", "allée", "porche", "caméra 1"],
    it: ["campanello", "porta d'ingresso", "vialetto", "portico", "camera 1"],
    pl: ["dzwonek", "drzwi wejściowe", "podjazd", "ganek", "kamera 1"],
    pt: ["campainha", "porta da frente", "entrada", "varanda", "câmera 1"],
  };

export interface CardPickerStubConfig {
  readonly cameras?: readonly (Pick<CameraConfig, "entity_id"> &
    Partial<CameraDefaults>)[];
}

export async function createCardPickerStubConfig(
  value: unknown,
): Promise<CardPickerStubConfig> {
  if (!isHomeAssistant(value)) return {};
  const entityId = preferredCameraEntityId(value);
  if (!entityId) return {};
  const api = createHomeAssistantApi(value);
  const frigate = await discoverFrigateCameras(api);
  const connection = frigate?.includes(entityId)
    ? "frigate_go2rtc"
    : "home_assistant";
  const defaults = await resolveCameraDefaults(api, entityId, connection);
  return {
    cameras: [
      connection === "frigate_go2rtc"
        ? { entity_id: entityId, ...defaults }
        : {
            entity_id: entityId,
            ...(defaults.ptz_enabled ? { ptz_enabled: true } : {}),
            ...(defaults.two_way_talk_enabled
              ? { two_way_talk_enabled: true }
              : {}),
          },
    ],
  };
}

export function preferredCameraEntityId(
  hass: HomeAssistant,
): string | undefined {
  const language = (hass.locale?.language ?? hass.language ?? "en")
    .replaceAll("_", "-")
    .split("-")[0]
    ?.toLowerCase();
  const localized = language
    ? (LOCALIZED_CAMERA_CANDIDATES[language] ?? [])
    : [];
  const cameras = Object.values(hass.states).filter(({ entity_id }) =>
    entity_id.startsWith("camera."),
  );

  for (const candidate of [...CAMERA_CANDIDATES, ...localized]) {
    const expected = comparableCameraName(candidate);
    const match = cameras.find((entity) => {
      const objectId = entity.entity_id.slice("camera.".length);
      return (
        comparableCameraName(objectId) === expected ||
        comparableCameraName(entity.attributes.friendly_name ?? "") === expected
      );
    });
    if (match) return match.entity_id;
  }
  return undefined;
}

function comparableCameraName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("en-US")
    .replace(/[’']/g, "")
    .trim()
    .replace(/\s+/g, " ");
}
