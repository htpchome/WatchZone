import { INTEGRATION_ID } from "../core/constants";
import type { HomeAssistantApi } from "../core/home-assistant";

export type SwipeTransition = "instant" | "fade" | "slide";

export interface SwipeSelection {
  readonly enabled: boolean;
  readonly view_ids: readonly string[];
  readonly excluded_preview_view_ids?: readonly string[];
  readonly mouse_swipe?: boolean;
  readonly transition?: SwipeTransition;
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
    readonly has_camera_optics?: boolean;
    readonly has_preview?: boolean;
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
    excluded_preview_view_ids: selection.excluded_preview_view_ids ?? [],
    mouse_swipe: selection.mouse_swipe ?? false,
    transition: selection.transition ?? "instant",
  });
}

export function fetchSwipeRoutes(
  api: Pick<HomeAssistantApi, "callWS">,
  dashboardPath: string,
): Promise<{
  readonly routes: readonly string[];
  readonly preview_routes?: readonly string[];
  readonly excluded_preview_routes?: readonly string[];
  readonly mouse_swipe: boolean;
  readonly transition?: SwipeTransition;
}> {
  return api.callWS({
    type: `${INTEGRATION_ID}/swipe_navigation/routes`,
    dashboard_path: dashboardPath,
  });
}
