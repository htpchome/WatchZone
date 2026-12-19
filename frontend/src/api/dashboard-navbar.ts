import type { HomeAssistantActionConfig } from "../core/config";
import { INTEGRATION_ID } from "../core/constants";
import type {
  HomeAssistantApi,
  HomeAssistantMessage,
} from "../core/home-assistant";

export type NavbarDevice = "phone" | "tablet";
export type NavbarPosition = "top" | "bottom";

export interface NavbarAssignment {
  readonly dashboard: string;
  readonly view: string | null;
}

export const navbarActionTypes = [
  "navigate",
  "url",
  "perform-action",
  "assist",
  "none",
] as const;

export interface NavbarAction extends HomeAssistantActionConfig {
  readonly action: (typeof navbarActionTypes)[number];
  readonly navigation_path?: string;
  readonly url_path?: string;
  readonly perform_action?: string;
}

export interface NavbarLink {
  readonly title: string;
  readonly path?: string;
  readonly tap_action?: NavbarAction;
  readonly hold_action?: NavbarAction;
  readonly double_tap_action?: NavbarAction;
  readonly icon: string;
  readonly show_title?: boolean;
}

export function navbarNavigationPath(link: NavbarLink): string {
  const action = link.tap_action;
  if (!action) return link.path ?? "";
  return action.action === "navigate" ? (action.navigation_path ?? "") : "";
}

export interface Navbar {
  readonly id: string;
  readonly name: string;
  readonly devices: readonly NavbarDevice[];
  readonly all_dashboards: boolean;
  readonly assignments: readonly NavbarAssignment[];
  readonly position: NavbarPosition;
  readonly keep_top?: boolean;
  readonly automatic: boolean;
  readonly links: readonly NavbarLink[];
}

export interface NavbarSettings {
  readonly revision: number;
  readonly bars: readonly Navbar[];
}

export interface NavbarCatalog extends NavbarSettings {
  readonly panel_icons?: Readonly<Record<string, string>>;
  readonly dashboards: readonly {
    readonly path: string;
    readonly title: string;
    readonly built_in?: boolean;
    readonly single_page?: boolean;
    readonly views: readonly {
      readonly id: string;
      readonly title: string;
      readonly path?: string;
      readonly icon?: string;
    }[];
  }[];
}

export interface ResolvedNavbar {
  readonly views: readonly string[] | null;
  readonly view_aliases?: Readonly<Record<string, string>>;
  readonly position: NavbarPosition;
  readonly keep_top?: boolean;
  readonly automatic: boolean;
  readonly automatic_links: readonly NavbarLink[];
  readonly custom_links: readonly NavbarLink[];
  readonly catalog_available: boolean;
}

export function fetchNavbarCatalog(
  api: HomeAssistantApi,
): Promise<NavbarCatalog> {
  return api.callWS({ type: `${INTEGRATION_ID}/dashboard_navbar/catalog` });
}

export function navbarDraft(draft: Navbar): Omit<Navbar, "id"> {
  return {
    name: draft.name,
    devices: draft.devices,
    all_dashboards: draft.all_dashboards,
    assignments: draft.assignments,
    position: draft.position,
    keep_top: draft.keep_top === true,
    automatic: draft.automatic,
    links: draft.links,
  };
}

export function saveNavbar(
  api: HomeAssistantApi,
  revision: number,
  barId: string,
  draft: Navbar | null,
): Promise<NavbarSettings> {
  return api.callWS({
    type: `${INTEGRATION_ID}/dashboard_navbar/save`,
    revision,
    bar_id: barId,
    bar: draft && navbarDraft(draft),
  });
}

export function fetchNavbarLayouts(
  send: <T>(message: HomeAssistantMessage) => Promise<T>,
  dashboard: string,
  device: NavbarDevice,
): Promise<readonly ResolvedNavbar[]> {
  return send({
    type: `${INTEGRATION_ID}/dashboard_navbar/layouts`,
    dashboard,
    device,
  });
}
