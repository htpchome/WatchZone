import type { HomeAssistant } from "../../core/home-assistant";

export function isSnapshotCamera(
  hass: HomeAssistant | undefined,
  entityId: string | undefined,
  connection: string | undefined,
): boolean {
  const features =
    entityId && hass?.states[entityId]?.attributes.supported_features;
  const streamFeature = 2;
  return (
    connection === "home_assistant" &&
    typeof features === "number" &&
    (features & streamFeature) === 0
  );
}
