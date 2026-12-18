import { INTEGRATION_ID } from "../core/constants";
import type { HomeAssistantApi } from "../core/home-assistant";

export interface SwipeSelection {
  readonly enabled: boolean;
  readonly view_ids: readonly string[];
}

export interface SwipeDashboard extends SwipeSelection {
  readonly dashboard_path: string;
  readonly title: string;
  readonly require_admin: boolean;
  readonly available: boolean;
  readonly views: readonly {
    readonly id: string;
    readonly title: string;
    readonly path: string;
    readonly subview: boolean;
  }[];
}

export interface SwipeCatalog {
  readonly dashboards: readonly SwipeDashboard[];
  readonly missing_dashboards: Readonly<Record<string, SwipeSelection>>;
}

export function fetchSwipeCatalog(
  api: HomeAssistantApi,
): Promise<SwipeCatalog> {
  return api.callWS<SwipeCatalog>({
    type: `${INTEGRATION_ID}/swipe_navigation/catalog`,
  });
}

export function saveSwipeSelection(
  api: HomeAssistantApi,
  dashboardPath: string,
  selection: SwipeSelection,
): Promise<void> {
  return api.callWS<void>({
    type: `${INTEGRATION_ID}/swipe_navigation/save`,
    dashboard_path: dashboardPath,
    enabled: selection.enabled,
    view_ids: selection.view_ids,
  });
}
