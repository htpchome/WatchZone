import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const recording = readFileSync(
  new URL("./fixtures/live-presentation.mp4", import.meta.url),
);

export async function installRecordings(
  page: Page,
  options: {
    dark: boolean;
    failedFront?: boolean;
    startupPending?: boolean;
    missingFront?: boolean;
    roundedCorners?: boolean;
    cameraOnly?: boolean;
    cameraOnlyCarousel?: "none" | "overlay" | "side_drawer" | "bottom_drawer";
    latestRibbonPosition?: "none" | "above" | "below";
    latestRibbonSize?: "small" | "medium" | "large";
    annotatedSnapshot?: string;
    annotatedSnapshotCrop?: readonly [number, number, number, number];
    liveControlsPosition?: "left" | "right";
    exportLibrary?: boolean;
    cameraSwitcher?: boolean;
    extraCameras?: number;
    frontTitle?: string;
    takeover?: boolean;
    takeoverMode?: "both" | "off";
    phone?: boolean;
    phonePlatform?: "Android" | "iOS";
    playerType?: "draggable" | "bottom_drawer" | "video_overlay";
    reviewCount?: number;
    reviewRequestDelayMs?: number;
    backReviewCount?: number;
    reviewThumbnail?: string;
    reviewSnapshot?: string;
    recordingFixture?: "live-presentation-4x3.mp4";
    eventCount?: number;
    eventThumbnail?: string | null;
    hourCount?: number;
    retainedDates?: readonly string[];
    mixedReviews?: boolean;
    previewUrl?: string;
    hoverPreviewEnabled?: boolean;
    standalone?: "hourly" | "timeline" | "details" | "events";
  },
) {
  const media = options.recordingFixture
    ? readFileSync(
        new URL(`./fixtures/${options.recordingFixture}`, import.meta.url),
      )
    : recording;
  await page.addInitScript(
    ({ phone, phonePlatform }) => {
      Date.now = () => Date.UTC(2026, 11, 5, 16);
      if (phone) {
        Object.defineProperty(navigator, "userAgentData", {
          configurable: true,
          value: { mobile: true, platform: phonePlatform ?? "Android" },
        });
        Object.defineProperty(navigator, "maxTouchPoints", {
          configurable: true,
          value: 5,
        });
      }
    },
    { phone: options.phone, phonePlatform: options.phonePlatform },
  );
  await page.route("**/history-recording.mp4*", (route) => {
    const headers = route.request().headers();
    const range = headers["range"]?.match(/^bytes=(\d+)-(\d*)$/);
    if (!range) return route.fulfill({ body: media, contentType: "video/mp4" });
    const start = Number(range[1]);
    const end = Math.min(
      media.length - 1,
      range[2] ? Number(range[2]) : media.length - 1,
    );
    return route.fulfill({
      status: 206,
      body: media.subarray(start, end + 1),
      contentType: "video/mp4",
      headers: {
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${media.length}`,
      },
    });
  });
  await page.route("**/history-thumbnail.svg*", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="100"><rect width="180" height="100" fill="#567"/></svg>',
    }),
  );
  await page.goto("/");
  await page.waitForFunction(() => customElements.get("camera-optics-card"));
  await page.locator("camera-optics-card").evaluate((element, options) => {
    const card = element as HTMLElement & {
      hass: unknown;
      setConfig(config: unknown): void;
    };
    const start = Date.UTC(2026, 11, 5, 15) / 1000;
    const sources = [
      {
        url: "/history-recording.mp4",
        content_type: "video/mp4",
        transport: "file",
      },
    ];
    const review = (id: string, offset: number) => ({
      id,
      camera: "front",
      classification: "alert",
      start_time: start + offset,
      end_time: start + offset + 3,
      labels: ["person"],
      sub_labels: [],
      zones: ["Porch"],
      related_event_ids: [`person-${id}`],
      thumbnail_url: options.reviewThumbnail ?? "/history-thumbnail.svg",
      reviewed: false,
      revision: id,
      playback_sources: sources,
      preferred_transport: "file",
      media_start_time: start + offset,
      media_end_time: start + offset + 3,
      clip_url: null,
      snapshot_url: options.reviewSnapshot ?? null,
      annotated_snapshot_url: options.annotatedSnapshot ?? null,
      annotated_snapshot_crop: options.annotatedSnapshotCrop ?? null,
      preview_url: options.previewUrl ?? null,
      analysis_description: options.cameraOnly
        ? "A visitor walked past the porch."
        : null,
      analysis_concerns: [],
      analysis_score: null,
      analysis_title: options.cameraOnly ? "Visitor at porch" : null,
      score: 0.9,
    });
    card.style.cssText = `display:block;width:100%;--ha-font-family-body:Arial,sans-serif;--ha-card-background:${options.dark ? "rgb(25,28,31)" : "rgb(245,246,247)"};--primary-text-color:${options.dark ? "#eee" : "#222"};--secondary-text-color:${options.dark ? "#aaa" : "#555"};--primary-color:#008fb7;--text-primary-color:#fff;color-scheme:${options.dark ? "dark" : "light"}`;
    document.body.style.margin = "0";
    document.body.style.fontFamily = "Arial, sans-serif";
    const extraCameras = Array.from(
      { length: options.extraCameras ?? 0 },
      (_, i) => ({
        entity_id: `camera.extra_${i}`,
        title: `Extra camera ${i}`,
      }),
    );
    card.setConfig({
      type: "custom:camera-optics-card",
      card_height_mode: "auto",
      stage_type: options.cameraOnly ? "camera_only" : "full",
      camera_only_carousel: options.cameraOnlyCarousel,
      latest_ribbon_position: options.latestRibbonPosition ?? "none",
      latest_ribbon_size: options.latestRibbonSize,
      view_timelapse_on_thumbnail_hover: options.hoverPreviewEnabled ?? true,
      live_media_player_overlay_buttons_position: options.liveControlsPosition,
      ...(options.cameraOnly ? { edge_to_edge_phone: false } : {}),
      recorded_media_player_type: options.playerType ?? "draggable",
      camera_switcher_overlay: options.cameraSwitcher ?? false,
      camera_rounded_corners: options.roundedCorners ?? true,
      ...(options.takeover !== undefined || options.takeoverMode !== undefined
        ? {
            alert_detection_takeover: options.takeoverMode ?? "both",
            start_alert_takeover_on: options.takeover ?? false,
          }
        : {}),
      cameras: [
        {
          entity_id: "camera.front",
          title: options.frontTitle ?? "Front porch",
        },
        ...extraCameras,
        { entity_id: "camera.back", title: "Back porch" },
      ],
    });
    const control = { ready: !options.startupPending };
    Object.assign(window, { recordingFixtureControl: control });
    const calls: Record<string, unknown>[] = [];
    Object.assign(window, { recordingFixtureCalls: calls });
    const reviewUpdates = new Map<string, Set<(value: unknown) => void>>();
    const latestReviews = new Map<
      string,
      Omit<ReturnType<typeof review>, "end_time"> & { end_time: number | null }
    >();
    Object.assign(window, {
      recordingFixturePublishReview: (
        camera = "front",
        step?: "active" | "finish" | "loaded",
      ) => {
        const entityId = `camera.${camera}`;
        const latestReview = {
          ...review(
            camera === "front" ? "new-review" : "new-back-review",
            3_590,
          ),
          camera,
        };
        const update = {
          ...latestReview,
          revision: step ? `${latestReview.id}:${step}` : latestReview.revision,
          ...(step === "active"
            ? {
                end_time: null,
                thumbnail_url: "/history-thumbnail.svg?active=1",
                playback_sources: [],
                snapshot_url: null,
                annotated_snapshot_url: null,
              }
            : step === "finish"
              ? {
                  thumbnail_url: "/history-thumbnail.svg?finished=1",
                  playback_sources: [],
                  snapshot_url: null,
                  annotated_snapshot_url: null,
                }
              : step === "loaded"
                ? {
                    thumbnail_url: "/history-thumbnail.svg?final=1",
                  }
                : {}),
        };
        if (step !== "finish") latestReviews.set(entityId, update);
        for (const callback of reviewUpdates.get(entityId) ?? [])
          callback({
            topic: "reviews",
            cameraName: camera,
            phase:
              step === "finish" ? "end" : step === "loaded" ? "update" : "new",
            ...(step === "loaded" ? {} : { review: update }),
          });
      },
    });
    const hass = {
      config: { time_zone: "UTC" },
      locale: { language: "en", time_zone: "server", time_format: "24" },
      states: {
        ...Object.fromEntries(
          extraCameras.map(({ entity_id, title }) => [
            entity_id,
            { entity_id, state: "idle", attributes: { friendly_name: title } },
          ]),
        ),
        "camera.back": {
          entity_id: "camera.back",
          state: "streaming",
          attributes: { friendly_name: "Back porch" },
        },
        "camera.front": {
          entity_id: "camera.front",
          state: "streaming",
          attributes: { friendly_name: "Front porch" },
        },
      },
      connection: {
        subscribeMessage: async (
          callback: (value: unknown) => void,
          message: Record<string, unknown>,
        ) => {
          if (
            message.type === "camera_optics/activity/subscribe" &&
            message.kind === "reviews" &&
            typeof message.entity_id === "string"
          ) {
            const callbacks = reviewUpdates.get(message.entity_id) ?? new Set();
            reviewUpdates.set(message.entity_id, callbacks);
            callbacks.add(callback);
            return () => void callbacks.delete(callback);
          }
          if (message.type === "camera_optics/camera/runtime/subscribe")
            callback({
              entity_id: message.entity_id,
              available: !(
                options.missingFront && message.entity_id === "camera.front"
              ),
              missing:
                options.missingFront && message.entity_id === "camera.front",
              suspended: false,
              supported: false,
            });
          return () => undefined;
        },
      },
      hassUrl: (path: string) => path,
      callService: async () => undefined,
      callWS: async (message: Record<string, unknown>) => {
        calls.push(message);
        if (message.type === "camera_optics/bootstrap/status")
          return {
            state: control.ready ? "ready" : "unavailable",
            backend_version: "test",
            saved_settings_version: 2,
            supported_settings_version: 2,
          };
        if (!control.ready && String(message.type).startsWith("camera_optics/"))
          throw { code: "unknown_command" };
        if (
          options.failedFront &&
          message.entity_id === "camera.front" &&
          /\/(reviews|recordings|events)\//.test(String(message.type))
        )
          throw new Error("Fixture camera unavailable");
        if (message.type === "auth/sign_path") return { path: message.path };
        if (message.type === "camera_optics/live/camera/ready")
          return { ready: false };
        if (message.type === "camera_optics/reviews/dates")
          return {
            dates: options.retainedDates ?? ["2026-12-04", "2026-12-05"],
          };
        if (message.type === "camera_optics/reviews/list") {
          if (options.reviewRequestDelayMs && message.summary_only === false)
            await new Promise((resolve) =>
              setTimeout(resolve, options.reviewRequestDelayMs),
            );
          const backRibbon =
            options.latestRibbonPosition &&
            options.latestRibbonPosition !== "none" &&
            message.entity_id === "camera.back";
          const latestReview = latestReviews.get(String(message.entity_id));
          const items = [
            ...(latestReview ? [latestReview] : []),
            ...Array.from(
              {
                length: backRibbon
                  ? (options.backReviewCount ?? 0)
                  : (options.reviewCount ?? 2),
              },
              (_, index) => ({
                ...review(
                  backRibbon
                    ? `back-review-${index + 1}`
                    : `review-${index + 1}`,
                  (backRibbon ? 201 : 1) + index * 4,
                ),
                camera: backRibbon ? "back" : "front",
                ...(options.mixedReviews && index === 1
                  ? {
                      classification: "detection",
                      labels: ["car"],
                      sub_labels: ["DeliveryDriver"],
                      zones: ["Driveway"],
                      reviewed: true,
                    }
                  : {}),
              }),
            ),
          ].filter(
            (review) =>
              !message.classification ||
              review.classification === message.classification,
          );
          if (
            options.latestRibbonPosition &&
            options.latestRibbonPosition !== "none"
          )
            return {
              items: items
                .filter(
                  ({ start_time }) =>
                    start_time < Number(message.before ?? Infinity),
                )
                .sort((a, b) => b.start_time - a.start_time)
                .slice(0, Number(message.limit ?? items.length)),
            };
          return { items };
        }
        if (message.type === "camera_optics/reviews/tracking_details")
          return {
            review_id: message.review_id,
            objects: [
              {
                id: "person-1",
                label: "person",
                sub_label: null,
                start_time: start + 1,
                end_time: start + 4,
                events: [
                  {
                    kind: "entered_zone",
                    timestamp: start + 2,
                    zones: ["Porch"],
                    score: 0.9,
                    area: 1,
                    area_percentage: 1,
                    ratio: 1,
                  },
                  {
                    kind: "left",
                    timestamp: start + 4,
                    zones: [],
                    score: null,
                    area: null,
                    area_percentage: null,
                    ratio: null,
                  },
                ],
              },
            ],
          };
        if (message.type === "camera_optics/recordings/list") {
          const date = String(message.selected_date ?? "2026-12-05");
          const dayHour = Date.parse(`${date}T15:00:00Z`) / 1000;
          return {
            days: options.retainedDates ?? ["2026-12-04", "2026-12-05"],
            hours: Array.from(
              { length: options.hourCount ?? 1 },
              (_, index) => {
                const hourStart = dayHour - index * 3600;
                return {
                  id: index ? `hour:${date}:${index}` : `hour:${date}`,
                  camera: "front",
                  start_time: hourStart,
                  end_time: hourStart + 12,
                  duration: 12,
                  timeline_start_time: hourStart,
                  timeline_end_time: hourStart + 3600,
                  download_url: "/history-recording.mp4",
                  playback_sources: sources,
                  preferred_transport: "file",
                  revision: date,
                  spans: [
                    {
                      start_time: hourStart,
                      end_time: hourStart + 12,
                      media_offset: 0,
                    },
                  ],
                  selection_spans: [
                    { start_time: hourStart, end_time: hourStart + 12 },
                  ],
                  selection_start_time: hourStart,
                  selection_end_time: hourStart + 12,
                  markers: [
                    {
                      id: "review-1",
                      classification: "alert",
                      start_time: hourStart + 1,
                      end_time: hourStart + 4,
                      thumbnail_url: "/history-thumbnail.svg",
                    },
                  ],
                };
              },
            ),
          };
        }
        if (message.type === "camera_optics/recordings/timeline")
          return {
            motion_status: "ready",
            preview_status: "ready",
            motion: [{ start_time: start, end_time: start + 12, level: 80 }],
            previews: [
              {
                id: "preview",
                kind: "image",
                url: "/history-thumbnail.svg",
                content_type: "image/webp",
                start_time: start,
                end_time: start + 12,
              },
            ],
          };
        if (message.type === "camera_optics/events/list") {
          const eventStart = message.selected_date
            ? Date.parse(`${message.selected_date}T15:00:00Z`) / 1000
            : start;
          return {
            items: Array.from(
              { length: options.eventCount ?? options.reviewCount ?? 2 },
              (_, index) => ({
                id: `person-review-${index + 1}`,
                camera: "front",
                start_time: eventStart + 1 + index * 4,
                end_time: eventStart + 4 + index * 4,
                label: options.mixedReviews && index === 1 ? "car" : "person",
                sub_label:
                  options.mixedReviews && index === 1 ? "DeliveryDriver" : null,
                zones:
                  options.mixedReviews && index === 1
                    ? ["Driveway"]
                    : ["Porch"],
                thumbnail_url:
                  options.eventThumbnail === undefined
                    ? "/history-thumbnail.svg"
                    : options.eventThumbnail,
                snapshot_url: null,
                clip_url: "/history-recording.mp4",
                has_clip: true,
                has_snapshot: false,
                score: 0.9,
                revision: `event-${index + 1}`,
                playback_sources: sources,
                preferred_transport: "file",
              }),
            ),
          };
        }
        if (message.type === "camera_optics/exports/list")
          return {
            items:
              options.cameraOnly || options.exportLibrary
                ? [
                    {
                      camera: "front",
                      entity_id: "camera.front",
                      id: "export-1",
                      case_id: null,
                      case_scope_id: "house",
                      provider_name: "Frigate",
                      created_time: start,
                      name: "Saved visitor",
                      in_progress: false,
                      revision: "one",
                      thumbnail_path: "/history-thumbnail.svg",
                      video_path: "/history-recording.mp4",
                      download_path: "/history-recording.mp4?download=true",
                    },
                  ]
                : [],
          };
        if (
          message.type === "camera_optics/cases/list" &&
          (options.cameraOnly || options.exportLibrary)
        )
          return {
            items: [
              {
                id: "case-1",
                name: "Visitor case",
                description: null,
                created_time: start,
                updated_time: start,
                download_path: "/case.zip",
                entity_id: "camera.front",
                scope_id: "house",
                scope_name: "House",
              },
            ],
            scopes: [{ id: "house", name: "House", entity_id: "camera.front" }],
          };
        return undefined;
      },
    };
    Object.assign(window, { recordingFixtureHass: hass });
    card.hass = hass;
  }, options);
  if (options.cameraOnly) {
    if (options.cameraOnlyCarousel !== "none")
      await expect(page.locator("wzc-carousel-frame")).toBeVisible();
    return page.locator("wzc-carousel-frame");
  }
  if (options.standalone) {
    await page.locator("wzc-camera").waitFor();
    await page.locator("camera-optics-card").evaluate(async (element, view) => {
      const source = `/src/stage/modules/recording-${view}/index.ts`;
      const dateSource = "/src/stage/media-date-context.ts";
      const filterSource = "/src/stage/activity/activity-filter-context.ts";
      const [
        { moduleDefinition },
        { MediaDateContext },
        { ActivityFilterContext },
      ] = await Promise.all([
        import(source),
        import(dateSource),
        import(filterSource),
      ]);
      await moduleDefinition.define();
      const camera = element.shadowRoot!.querySelector(
        "wzc-camera",
      ) as HTMLElement & {
        api: unknown;
        cameraSelection: unknown;
        cameraSession: unknown;
        selectionId: string;
      };
      const module = moduleDefinition.createElement();
      module.id = "standalone-recording-module";
      module.style.cssText = "display:block;height:360px;width:100%";
      moduleDefinition.updateElement(
        module,
        moduleDefinition.validateConfig({
          targetModuleId: camera.selectionId,
          roundedCorners: true,
          shadows: true,
        }),
        {
          api: camera.api,
          card: element,
          cameraSelection: camera.cameraSelection,
          cameraSession: camera.cameraSession,
          mediaDate: new MediaDateContext(),
          activityFilter: new ActivityFilterContext(),
          placeableId: "standalone-recording-module",
        },
      );
      element.shadowRoot!.append(module);
    }, options.standalone);
    return page.locator("#standalone-recording-module");
  }
  await page
    .getByRole("navigation", { name: "Activity modules", exact: true })
    .getByRole("button", { name: "Recordings", exact: true })
    .click();
  const recordings = page.locator(
    '[data-layout-node$="default-recordings-module"]',
  );
  // Zero rows alone also matches an unmounted/pending module. Wait for its
  // actual empty result before callers start another configuration change.
  if (options.hourCount === 0)
    await expect(recordings.locator(".empty-state")).toBeVisible();
  else
    await expect(recordings.locator(".tile:not(.skeleton)")).toHaveCount(
      options.hourCount ?? 1,
    );
  return recordings;
}
