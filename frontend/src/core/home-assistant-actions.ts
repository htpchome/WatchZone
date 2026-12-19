import type { HomeAssistantActionConfig } from "./config";

export type HomeAssistantActionGesture = "double_tap" | "hold" | "tap";

export function dispatchHomeAssistantAction(
  host: HTMLElement,
  config: HomeAssistantActionConfig,
  entityId: string | undefined,
  gesture: HomeAssistantActionGesture,
): void {
  const actionKey = `${gesture}_action`;
  host.dispatchEvent(
    new CustomEvent("hass-action", {
      bubbles: true,
      composed: true,
      detail: {
        action: gesture,
        config: {
          ...(entityId ? { entity: entityId } : {}),
          [actionKey]: config,
        },
      },
    }),
  );
}
