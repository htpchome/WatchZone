import { INTEGRATION_ID } from "../core/constants";
import type { HomeAssistant } from "../core/home-assistant";

export interface DiagnosticRecord {
  readonly sequence: number;
  readonly first_occurred: string;
  readonly last_occurred: string;
  readonly level: string;
  readonly category: string;
  readonly code: string;
  readonly message: string;
  readonly repeat_count: number;
}

export interface BackendDiagnosticLog {
  readonly enabled: boolean;
  readonly record_limit: number;
  readonly estimated_byte_limit: number;
  readonly estimated_bytes: number;
  readonly evicted_records: number;
  readonly rate_limited_events: number;
  readonly records: readonly DiagnosticRecord[];
}

export interface AdministrationSettings {
  readonly entry_id: string;
  readonly version: string;
  readonly preloaded_cameras: readonly string[];
  readonly camera_limit: number;
  readonly diagnostic_logging: boolean;
  readonly webrtc_candidates?: readonly string[];
  readonly preload_status: readonly {
    readonly entity_id: string;
    readonly state: string;
  }[];
  readonly backend_log?: BackendDiagnosticLog;
}

export function requestAdministration(
  hass: HomeAssistant,
  entryId: string,
  update: {
    readonly preloaded_cameras?: readonly string[];
    readonly diagnostic_logging?: boolean;
    readonly webrtc_candidates?: readonly string[];
    readonly include_diagnostics?: boolean;
  } = {},
): Promise<AdministrationSettings> {
  return hass.callWS<AdministrationSettings>({
    type: `${INTEGRATION_ID}/administration`,
    entry_id: entryId,
    ...update,
  });
}
