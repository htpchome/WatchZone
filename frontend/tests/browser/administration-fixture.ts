import { expect, type Page } from "@playwright/test";
import type { HomeAssistant } from "../../src/core/home-assistant";
import type { Navbar, NavbarCatalog } from "../../src/api/dashboard-navbar";
import type { SwipeCatalog } from "../../src/api/swipe-navigation";
import type { CameraGroup } from "../../src/api/camera-groups";
import type {
  AdministrationSettings,
  DiagnosticRecord,
} from "../../src/api/administration";

export async function openAdministration(
  page: Page,
  width = 1100,
  records: readonly DiagnosticRecord[] = [],
  groups: readonly CameraGroup[] = [],
  swipe: SwipeCatalog = { dashboards: [], missing_dashboards: {} },
  navbars: NavbarCatalog = { dashboards: [], bars: [], revision: 0 },
) {
  await page.setViewportSize({ width, height: 740 });
  await page.route("**/administration-fixture*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{height:100%;margin:0;font:16px sans-serif}</style></head><body><script type="module" src="/@vite/client"></script><script type="module" src="/src/features/administration/index.ts"></script></body></html>',
    }),
  );
  await page.goto("/administration-fixture?config_entry=entry-1");
  await page.waitForFunction(() => !!customElements.get("wzc-administration"));
  await page.evaluate(
    ({ records, groups, swipe, navbars }) => {
      const panel = document.createElement(
        "wzc-administration",
      ) as HTMLElement & { hass: HomeAssistant };
      const settings: AdministrationSettings = {
        entry_id: "entry-1",
        version: "test",
        preloaded_cameras: ["camera.c0"],
        camera_limit: 12,
        diagnostic_logging: records.length > 0,
        preload_status: [{ entity_id: "camera.c0", state: "pending" }],
      };
      const fixture = {
        calls: [] as Record<string, unknown>[],
        settings,
        fail: false,
        records,
        groups: [...groups],
        revision: 1,
        swipe,
        navbars,
      };
      (
        window as unknown as { administrationFixture: typeof fixture }
      ).administrationFixture = fixture;
      panel.hass = {
        states: Object.fromEntries(
          Array.from({ length: 16 }, (_, i) => [
            `camera.c${i}`,
            {
              entity_id: `camera.c${i}`,
              state: "idle",
              attributes: { friendly_name: `Camera ${i}` },
            },
          ]),
        ),
        connection: { subscribeMessage: async () => () => undefined },
        callWS: async <T>(
          message: Readonly<Record<string, unknown>>,
        ): Promise<T> => {
          fixture.calls.push({ ...message });
          if (fixture.fail) throw new Error("Not available");
          if (message.type === "camera_optics/dashboard_navbar/catalog") {
            return fixture.navbars as T;
          }
          if (message.type === "camera_optics/dashboard_navbar/save") {
            const id = (message.bar_id as string) || "navbar-1";
            const draft = message.bar as Omit<Navbar, "id"> | null;
            fixture.navbars = {
              ...fixture.navbars,
              revision: fixture.navbars.revision + 1,
              bars: [
                ...fixture.navbars.bars.filter((bar) => bar.id !== id),
                ...(draft ? [{ id, ...draft }] : []),
              ],
            };
            return fixture.navbars as T;
          }
          if (message.type === "camera_optics/swipe_navigation/catalog")
            return fixture.swipe as T;
          if (message.type === "camera_optics/swipe_navigation/save") {
            fixture.swipe = {
              ...fixture.swipe,
              dashboards: fixture.swipe.dashboards.map((dashboard) =>
                dashboard.dashboard_path === message.dashboard_path
                  ? {
                      ...dashboard,
                      enabled: message.enabled as boolean,
                      mouse_swipe: message.mouse_swipe as boolean,
                      view_ids: message.view_ids as string[],
                      excluded_preview_view_ids:
                        message.excluded_preview_view_ids as string[],
                    }
                  : dashboard,
              ),
            };
            return undefined as T;
          }
          if (message.type === "camera_optics/camera_groups/list")
            return {
              revision: fixture.revision,
              can_manage: true,
              groups: fixture.groups,
              scopes: [
                {
                  id: "frigate:one",
                  name: "Home NVR",
                  entity_id: "camera.c0",
                  entity_ids: ["camera.c0", "camera.c1", "camera.c2"],
                  can_manage: true,
                  available: true,
                },
              ],
            } as T;
          if (message.type === "camera_optics/camera_groups/save") {
            const id = (message.group_id as string | undefined) ?? "custom:new";
            const saved = {
              id,
              name: message.name as string,
              source: message.scope_id
                ? ("provider" as const)
                : ("custom" as const),
              ...(message.scope_id
                ? {
                    scope_id: message.scope_id as string,
                    scope_name: "Home NVR",
                    provider_name: "Frigate",
                  }
                : {}),
              entity_ids: message.entity_ids as string[],
              unmapped_count: 0,
              can_edit: true,
            };
            fixture.groups = [
              ...fixture.groups.filter((group) => group.id !== id),
              saved,
            ];
            return { revision: ++fixture.revision, id } as T;
          }
          if (message.type === "camera_optics/camera_groups/delete") {
            fixture.groups = fixture.groups.filter(
              (group) => group.id !== message.group_id,
            );
            return { revision: ++fixture.revision } as T;
          }
          if (message.preloaded_cameras)
            fixture.settings = {
              ...fixture.settings,
              preloaded_cameras: message.preloaded_cameras as string[],
            };
          if (typeof message.diagnostic_logging === "boolean")
            fixture.settings = {
              ...fixture.settings,
              diagnostic_logging: message.diagnostic_logging,
            };
          if (Array.isArray(message.webrtc_candidates)) {
            if (message.webrtc_candidates.some((value) => value.includes(":")))
              throw { code: "invalid_webrtc_candidates" };
            fixture.settings = {
              ...fixture.settings,
              webrtc_candidates: message.webrtc_candidates,
            };
          }
          return {
            ...fixture.settings,
            ...(message.include_diagnostics
              ? {
                  backend_log: {
                    enabled: fixture.settings.diagnostic_logging,
                    record_limit: 200,
                    estimated_byte_limit: 196608,
                    estimated_bytes: 0,
                    evicted_records: 0,
                    rate_limited_events: 0,
                    records: fixture.records,
                  },
                }
              : {}),
          } as T;
        },
        callService: async <T>() => undefined as T,
        hassUrl: (path) => path,
        language: "en",
      };
      document.body.append(panel);
    },
    { records, groups, swipe, navbars },
  );
  await expect(
    page.getByRole("heading", { name: "Preloaded Cameras" }),
  ).toBeVisible();
  return page.locator("wzc-administration");
}
