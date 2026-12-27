import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { CameraGroup } from "../../src/api/camera-groups";
import type { HomeAssistantApi } from "../../src/core/home-assistant";
import type { MediaSessionRequest } from "../../src/core/media-session-manager";
import type { ConfiguredStageFlow } from "../../src/core/stage";
import type {
  LiveSnapshotInterval,
  PreviewPageConfig,
} from "../../src/core/config";

export async function installPreview(
  page: Page,
  width: number,
  phone = false,
  height = 900,
  options: {
    realMedia?: boolean;
    cameraOnly?: boolean;
    ptzDrawerSide?: "left" | "right";
    ptzOverlaySide?: "left" | "right";
    ptzPresets?: readonly string[];
    liveMediaFixture?: "live-presentation-4x3.mp4";
    reviewCount?: number;
    timezone?: string;
    missingFirst?: boolean;
    snapshotCamera?: string;
    authenticatedSnapshots?: boolean | "with-camera-token";
    liveSnapshotInterval?: LiveSnapshotInterval;
    validateResume?: boolean;
    groups?: readonly CameraGroup[];
    includeGroups?: boolean;
    cameraGroups?: readonly string[] | null;
    previewSettings?: Partial<PreviewPageConfig>;
    stageFlow?: ConfiguredStageFlow;
    reversedStageLayouts?: readonly string[];
    beforeConfigure?: (page: Page) => Promise<void>;
  } = {},
) {
  await page.addInitScript(() => {
    if (customElements.get("ha-button")) return;
    customElements.define(
      "ha-button",
      class extends HTMLElement {
        private readonly _button: HTMLButtonElement;

        constructor() {
          super();
          const root = this.attachShadow({
            mode: "open",
            delegatesFocus: true,
          });
          root.innerHTML = `
          <style>
            :host { display: inline-flex; min-inline-size: 0; }
            button { display: flex; align-items: center; font: inherit; }
            :host([size="s"]) button { min-block-size: 32px; padding-inline: 12px; }
          </style>
          <button type="button" part="base">
            <slot name="start"></slot><span part="label"><slot></slot></span><slot name="end"></slot>
          </button>
        `;
          this._button = root.querySelector("button")!;
        }

        override focus(options?: FocusOptions) {
          this._button.focus(options);
        }
      },
    );
  });
  await page.setViewportSize({ width, height });
  if (phone)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: { mobile: true, platform: "Android" },
      });
      Object.defineProperty(navigator, "maxTouchPoints", {
        configurable: true,
        value: 5,
      });
    });
  await page.route("**/preview-still.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#567"/></svg>',
    }),
  );
  if (options.realMedia) {
    const recording = readFileSync(
      new URL(
        `./fixtures/${options.liveMediaFixture ?? "live-presentation.mp4"}`,
        import.meta.url,
      ),
    );
    await page.route("**/preview-live.mp4", (route) => {
      const range = /^bytes=(\d+)-(\d*)$/.exec(
        route.request().headers()["range"] ?? "",
      );
      if (!range)
        return route.fulfill({
          body: recording,
          contentType: "video/mp4",
          headers: { "Accept-Ranges": "bytes" },
        });
      const start = Number(range[1]);
      const end = range[2]
        ? Math.min(Number(range[2]), recording.length - 1)
        : recording.length - 1;
      return route.fulfill({
        status: 206,
        body: recording.subarray(start, end + 1),
        contentType: "video/mp4",
        headers: {
          "Accept-Ranges": "bytes",
          "Content-Range": `bytes ${start}-${end}/${recording.length}`,
        },
      });
    });
  }
  await page.goto("/");
  await page.waitForFunction(() => !!customElements.get("camera-optics-card"));
  const { beforeConfigure, ...fixtureOptions } = options;
  await beforeConfigure?.(page);
  await page
    .locator("camera-optics-card")
    .evaluate(async (element, options) => {
      const realMedia = options.realMedia === true;
      const playbackPath = "/src/core/media-playback.ts";
      const { resumeMediaElement } = await import(playbackPath);
      const ptzSide = options.ptzOverlaySide ?? options.ptzDrawerSide;
      const card = element as HTMLElement & {
        hass: unknown;
        setConfig(config: unknown): void;
      };
      const cameras = Array.from({ length: 8 }, (_, index) => ({
        entity_id: `camera.preview_${index + 1}`,
        title: `Camera ${index + 1}`,
        ...(index === 2 && ptzSide
          ? {
              ptz_enabled: true,
              lights: [{ entity_id: "light.porch" }],
            }
          : {}),
        ...(index === 0
          ? {
              additional_camera: {
                entity_id: "camera.preview_2",
                layout: "side_by_side",
              },
              group_name: "Group A/B",
              lights: [{ entity_id: "light.porch" }],
            }
          : {}),
      }));
      const fixture = {
        groups: options.groups ?? [],
        groupCalls: [] as string[],
        config: {} as Record<string, unknown>,
        serviceCalls: [] as unknown[],
        created: [] as string[],
        parked: [] as string[],
        activity: new Map<string, (value: unknown) => void>(),
        activitySubscriberSets: new Map<
          string,
          Set<(value: unknown) => void>
        >(),
      };
      (window as unknown as { previewFixture: typeof fixture }).previewFixture =
        fixture;
      const managerPath = "/src/core/media-session-manager.ts";
      const { getMediaSessionManager } = await import(managerPath);
      const manager = getMediaSessionManager();
      manager.setCameraMuted("camera.preview_3", false);
      const acquire = manager.acquire.bind(manager);
      manager.acquire = (request: MediaSessionRequest) =>
        acquire({
          ...request,
          factory: async (
            _api: HomeAssistantApi,
            _entityId: string,
            signal: AbortSignal,
          ) => {
            fixture.created.push(request.entityId);
            const video = document.createElement("video");
            video.muted = true;
            video.defaultMuted = true;
            video.autoplay = true;
            if (realMedia && request.key.includes(":hls:")) {
              video.playsInline = true;
              video.loop = true;
              await new Promise<void>((resolve, reject) => {
                video.addEventListener("loadeddata", () => resolve(), {
                  once: true,
                });
                video.addEventListener(
                  "error",
                  () => reject(new Error("Fixture video failed")),
                  { once: true },
                );
                signal.addEventListener(
                  "abort",
                  () => reject(new DOMException("Aborted", "AbortError")),
                  { once: true },
                );
                video.src = "/preview-live.mp4";
                video.load();
              });
            } else {
              video.play = async () => undefined;
              video.pause = () => undefined;
            }
            return {
              video,
              transport: "hls_native",
              close: () => {
                video.pause();
                video.removeAttribute("src");
                video.remove();
              },
              park: () => {
                fixture.parked.push(request.entityId);
                video.pause();
              },
              resume: () => {
                if (
                  options.validateResume &&
                  realMedia &&
                  request.key.includes(":hls:")
                )
                  return resumeMediaElement(video);
                void video.play().catch(() => undefined);
              },
            };
          },
        });
      const hass = {
        locale: { language: "en", time_zone: options.timezone },
        fetchWithAuth: options.authenticatedSnapshots
          ? (path: string, init?: RequestInit) =>
              fetch(path, { ...init, headers: { "X-Test-HA-Auth": "yes" } })
          : undefined,
        states: {
          ...Object.fromEntries(
            cameras.map(({ entity_id, title }) => [
              entity_id,
              {
                entity_id,
                state: "streaming",
                attributes: {
                  friendly_name: title,
                  ...(entity_id === options.snapshotCamera
                    ? {
                        supported_features: 0,
                        ...(options.authenticatedSnapshots === true
                          ? {}
                          : {
                              entity_picture: `/api/camera_proxy/${entity_id}?token=fixture-token`,
                            }),
                      }
                    : {
                        entity_picture: `/preview-still.svg?camera=${entity_id}`,
                      }),
                },
              },
            ]),
          ),
          "light.porch": {
            entity_id: "light.porch",
            state: "off",
            attributes: { friendly_name: "Porch" },
          },
        },
        connection: {
          subscribeMessage: async (
            callback: (value: unknown) => void,
            message: { entity_id?: string; kind?: string; type: string },
          ) => {
            if (message.type === "camera_optics/activity/subscribe") {
              const key = `${message.entity_id}:${message.kind}`;
              let subscribers = fixture.activitySubscriberSets.get(key);
              if (!subscribers) {
                subscribers = new Set();
                fixture.activitySubscriberSets.set(key, subscribers);
                const listeners = subscribers;
                fixture.activity.set(key, (notification) => {
                  for (const listener of [...listeners]) listener(notification);
                });
              }
              subscribers.add(callback);
              const listeners = subscribers;
              return () => {
                listeners.delete(callback);
                if (listeners.size === 0) {
                  fixture.activitySubscriberSets.delete(key);
                  fixture.activity.delete(key);
                }
              };
            }
            if (message.type === "camera_optics/camera/runtime/subscribe")
              callback({
                entity_id: message.entity_id,
                supported: false,
                available: !(
                  options.missingFirst &&
                  message.entity_id === "camera.preview_1"
                ),
                missing:
                  options.missingFirst &&
                  message.entity_id === "camera.preview_1",
                suspended: false,
              });
            return () => undefined;
          },
        },
        hassUrl: (path: string) => path,
        callService: async (...args: unknown[]) => {
          fixture.serviceCalls.push(args);
        },
        callWS: async (message: { type: string; preset?: string }) => {
          if (message.type === "camera_optics/ptz/capability")
            return {
              supported: true,
              pan: true,
              tilt: true,
              presets: options.ptzPresets ?? ["Entrance"],
            };
          if (message.type === "camera_optics/ptz/preset") {
            fixture.serviceCalls.push(message.preset);
            return {};
          }
          if (message.type === "camera_optics/live/camera/ready")
            return { ready: false };
          if (message.type.startsWith("camera_optics/camera_groups/"))
            fixture.groupCalls.push(message.type);
          if (message.type === "camera_optics/camera_groups/list")
            return {
              revision: 0,
              can_manage: true,
              groups: fixture.groups,
              scopes: [],
            };
          if (message.type.startsWith("camera_optics/camera_groups/"))
            return { revision: 1 };
          if (message.type.endsWith("/dates")) return { dates: [] };
          if (
            message.type === "camera_optics/reviews/list" &&
            options.reviewCount
          ) {
            const now = Math.floor(Date.now() / 1000);
            return {
              items: Array.from(
                { length: options.reviewCount },
                (_, index) => ({
                  id: `preview-review-${index}`,
                  camera: "preview_1",
                  classification: "detection",
                  start_time: now - 60 - index * 30,
                  end_time: now - 50 - index * 30,
                  media_start_time: now - 60 - index * 30,
                  media_end_time: now - 50 - index * 30,
                  labels: ["person"],
                  sub_labels: [],
                  zones: [],
                  related_event_ids: [],
                  playback_sources: [],
                  preferred_transport: "file",
                  thumbnail_url: null,
                  snapshot_url: null,
                  preview_url: null,
                  clip_url: null,
                  reviewed: false,
                  revision: "1",
                }),
              ),
            };
          }
          if (message.type.endsWith("/list")) return { items: [] };
          return undefined;
        },
      };
      card.hass = hass;
      Object.assign(fixture, { hass });
      fixture.config = {
        type: "custom:camera-optics-card",
        camera_switcher_overlay: true,
        ...(ptzSide
          ? {
              ptz_overlay_control: options.ptzOverlaySide
                ? "overlay"
                : "side_drawer",
              live_media_player_overlay_buttons_position: ptzSide,
            }
          : {}),
        ...(options.cameraOnly ? { stage_type: "camera_only" } : {}),
        card_height_mode: "fit_viewport",
        card_height_mode_phone: "fit_viewport",
        live_snapshot_interval: options.liveSnapshotInterval,
        cameras,
        ...(options.stageFlow ? { stage_flow: options.stageFlow } : {}),
        reversed_stage_layouts: options.reversedStageLayouts,
        preview_page: {
          ...options.previewSettings,
          ...(options.cameraGroups !== undefined
            ? { camera_groups: options.cameraGroups }
            : options.includeGroups === false
              ? { include_groups: false }
              : {}),
        },
      };
      card.setConfig(fixture.config);
    }, fixtureOptions);
  await expect(page.locator("wzc-camera")).toBeVisible();
  if (options.stageFlow || options.cameraOnly) return;
  await page
    .locator("wzc-camera-navigation")
    .getByRole("tab", { name: "All", exact: true })
    .click();
  await expect(page.locator("wzc-camera-preview")).toBeVisible();
}
