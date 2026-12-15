import { afterEach, describe, expect, it, vi } from "vitest";
import type { LitElement } from "lit";

import { CameraSelectionContext } from "../src/stage/camera-selection-context";
import { ActivityFilterContext } from "../src/stage/activity";
import { MediaDateContext } from "../src/stage/media-date-context";
import {
  ACTIVITY_LIST_INTENT_EVENT,
  ACTIVITY_LIST_TAG,
  RECORDED_MEDIA_OPEN_EVENT,
  REVIEWS_TAG,
} from "../src/core/constants";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { RecordedMediaRequest } from "../src/core/recorded-media";
import type { ReviewCollection } from "../src/stage/activity/review-collection/reviews";
import type { ActivityListItem } from "../src/ui/activity-list";
import "../src/stage/activity/review-collection/reviews";

vi.mock("../src/api/activity-updates", () => ({
  subscribeActivityUpdates: vi.fn(
    async (
      api: HomeAssistantApi,
      entityId: string,
      kind: "events" | "reviews",
      callback: (payload: unknown) => void,
    ) =>
      api.subscribeMessage(
        callback,
        {
          type: "camera_optics/activity/subscribe",
          entity_id: entityId,
          kind,
        },
        { resubscribe: true },
      ),
  ),
}));

const reviews = [
  {
    analysis_description:
      "The resident enters the garage and approaches the red car.",
    analysis_concerns: [],
    analysis_score: 0.98,
    analysis_title: "Resident entering garage",
    camera: "front",
    classification: "alert",
    clip_url: "/alert.mp4",
    download_url: "/alert.mp4?download=true",
    end_time: 124,
    id: "frigate:review-1",
    labels: ["person", "bird"],
    media_end_time: 129,
    media_start_time: 95,
    playback_sources: [
      { content_type: "video/mp4", transport: "file", url: "/alert.mp4" },
    ],
    preferred_transport: "hls",
    preview_url: "/review-1-preview.gif",
    revision: "revision-1",
    related_event_ids: ["frigate:event-1", "frigate:event-2"],
    reviewed: true,
    score: 0.87,
    snapshot_url: "/alert-snapshot.jpg",
    start_time: 100,
    sub_labels: ["Resident", "Northern Mockingbird", "American Goldfinch"],
    thumbnail_url: "/alert.webp",
    zones: ["driveway"],
  },
  {
    analysis_description: null,
    analysis_concerns: [],
    analysis_score: null,
    analysis_title: null,
    camera: "front",
    classification: "detection",
    clip_url: "/detection.mp4",
    download_url: "/detection.mp4?download=true",
    end_time: 90,
    id: "frigate:review-2",
    labels: ["cat"],
    media_end_time: 95,
    media_start_time: 75,
    playback_sources: [
      {
        content_type: "application/vnd.apple.mpegurl",
        transport: "hls",
        url: "/detection.m3u8",
      },
    ],
    preferred_transport: "hls",
    preview_url: "/review-2-preview.gif",
    revision: "revision-2",
    related_event_ids: ["frigate:event-3"],
    reviewed: false,
    score: 0.79,
    snapshot_url: null,
    start_time: 80,
    sub_labels: [],
    thumbnail_url: "/detection.webp",
    zones: [],
  },
] as const;

describe("reviews module", () => {
  HTMLDialogElement.prototype.showModal ??= function (): void {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (): void {
    this.removeAttribute("open");
  };

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads recent alerts across configured cameras without publishing shared filters", async () => {
    const callWS = vi.fn().mockResolvedValue({ items: reviews });
    const unsubscribe = vi.fn();
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn().mockResolvedValue(unsubscribe),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const filterContext = new ActivityFilterContext();
    const publish = vi.spyOn(filterContext, "publishReviews");
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.presentation = "recent-thumbnails";
    module.recentScope = "all";
    module.classification = "alerts";
    module.hoverPreviewEnabled = false;
    module.activityFilter = filterContext;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [
          { entityId: "camera.front", label: "Front" },
          { entityId: "camera.back", label: "Back" },
        ],
      },
      vi.fn(),
    );
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith(
        expect.objectContaining({
          entity_id: "camera.back",
          classification: "alert",
          limit: 10,
        }),
      );
      expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
    });
    const list = module.shadowRoot?.querySelector(
      ACTIVITY_LIST_TAG,
    ) as HTMLElement & {
      items: readonly ActivityListItem[];
    };
    expect(list.items[0]?.hoverPreviewUrl).toBe("/review-1-preview.gif");
    expect(publish).not.toHaveBeenCalled();
    expect(
      callWS.mock.calls.every(
        ([request]) => request.type === "camera_optics/reviews/list",
      ),
    ).toBe(true);
    module.recentScope = "active";
    await vi.waitFor(() => expect(unsubscribe).toHaveBeenCalled());
    await module.updateComplete;
    module.remove();
  });

  it("keeps All-camera alert source attribution after the active camera changes", async () => {
    const callWS = vi.fn().mockImplementation(async (request) => ({
      items: [
        { ...reviews[0], id: request.entity_id, camera: request.entity_id },
      ],
    }));
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    Object.assign(module, {
      api,
      presentation: "recent-thumbnails",
      recentScope: "all",
      cameraSelection: selection,
      targetModuleId: "camera-module",
    });
    document.body.append(module);
    const items = [
      { entityId: "camera.front", label: "Front" },
      { entityId: "camera.back", label: "Back" },
    ];
    const owner = {};
    selection.publish(
      "camera-module",
      owner,
      {
        activeEntityId: "camera.front",
        items,
        activeReviews: [{ ...reviews[0], id: "unattributed-seed" }],
      },
      vi.fn(),
    );
    const list = () =>
      module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as HTMLElement & {
        items: readonly ActivityListItem[];
      };
    await vi.waitFor(() => expect(list().items).toHaveLength(2));
    expect(list().items.map(({ id }) => id)).not.toContain("unattributed-seed");
    selection.publish(
      "camera-module",
      owner,
      { activeEntityId: "camera.back", items },
      vi.fn(),
    );
    await module.updateComplete;
    const front = list().items.find(({ id }) => id === "camera.front")!;
    let opened: RecordedMediaRequest | undefined;
    module.addEventListener(RECORDED_MEDIA_OPEN_EVENT, (event) => {
      opened = event.detail;
    });
    list().dispatchEvent(
      new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: { kind: "open_media", media: "video", item: front },
      }),
    );
    expect(opened?.metadata?.camera).toBe("Front");
    expect(front.sourceEntityId).toBe("camera.front");
    list().dispatchEvent(
      new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: { kind: "open_analysis", item: front },
      }),
    );
    await module.updateComplete;
    expect(
      (
        module.shadowRoot?.querySelector(
          "wzc-review-analysis-dialog",
        ) as HTMLElement & { centered: boolean }
      ).centered,
    ).toBe(true);
    module.remove();
  });

  it("presents alert and detection review activity", async () => {
    const callWS = vi.fn().mockResolvedValue({ items: reviews });
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const filterContext = new ActivityFilterContext();
    const dateContext = new MediaDateContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.activityFilter = filterContext;
    module.mediaDate = dateContext;
    module.cameraSelection = selection;
    module.historyDays = 5;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(2);
    });
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "camera_optics/reviews/list",
        entity_id: "camera.front",
        limit: 10,
      }),
    );
    expect(
      [
        ...(activityRoot(module)?.querySelectorAll(
          ".badges wzc-badge[data-badge-index]",
        ) ?? []),
      ].map(({ textContent }) => textContent?.trim()),
    ).toEqual([
      "Person",
      "Bird",
      "Resident",
      "Northern Mockingbird",
      "American Goldfinch",
      "Alert",
      "Cat",
      "Detection",
    ]);
    expect(
      activityRoot(module)?.querySelectorAll(".thumbnail-wrap.alert"),
    ).toHaveLength(1);
    expect(
      activityRoot(module)?.querySelectorAll(".thumbnail-wrap.detection"),
    ).toHaveLength(1);
    module.activityThumbnailOutlineMode = "alerts";
    await module.updateComplete;
    await (
      module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
        (LitElement & { updateComplete: Promise<boolean> }) | null
    )?.updateComplete;
    expect(
      activityRoot(module)?.querySelectorAll(".thumbnail-wrap.alert"),
    ).toHaveLength(1);
    expect(
      activityRoot(module)?.querySelectorAll(".thumbnail-wrap.detection"),
    ).toHaveLength(0);
    expect(
      activityRoot(module)?.querySelectorAll<HTMLButtonElement>(
        'button[aria-label="View snapshot"]',
      ),
    ).toHaveLength(1);
    expect(
      activityRoot(module)?.querySelector<HTMLButtonElement>(
        'button[aria-label="Download clip"]',
      ),
    ).not.toBeNull();
    const list = module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
      | (HTMLElement & {
          items: readonly { hoverPreviewUrl?: string | null }[];
          updateComplete: Promise<boolean>;
        })
      | null;
    expect(list?.items[0]?.hoverPreviewUrl).toBe("/review-1-preview.gif");
    module.hoverPreviewEnabled = false;
    await module.updateComplete;
    expect(list?.items[0]?.hoverPreviewUrl).toBeNull();
    module.shadows = false;
    await module.updateComplete;
    await list?.updateComplete;
    expect(
      activityRoot(module)
        ?.querySelector(".viewport")
        ?.classList.contains("no-shadows"),
    ).toBe(true);
    expect(activityRoot(module)?.querySelector(".duration")?.textContent).toBe(
      "34s",
    );
    dateContext.select("1970-01-02");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(0);
    dateContext.select(undefined);
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(2);
    filterContext.setClassification("camera.front", "alert");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
    filterContext.setClassification("camera.front", "all");
    filterContext.toggleLabel("camera.front", "cat");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
    filterContext.clearLabels("camera.front");
    filterContext.setReviewStatus("camera.front", "reviewed");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
    filterContext.setReviewStatus("camera.front", "all");
    filterContext.toggleZone("camera.front", "driveway");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
    filterContext.resetFilters("camera.front");
    await module.updateComplete;
    expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(2);
  });

  it("places the physical camera name first for grouped review activity", async () => {
    const callWS = vi.fn(async (message: { entity_id?: string }) => ({
      items: [
        {
          ...reviews[1],
          camera:
            message.entity_id === "camera.driveway" ? "driveway" : "porch",
          id:
            message.entity_id === "camera.driveway"
              ? "frigate:driveway-review"
              : "frigate:porch-review",
          start_time: message.entity_id === "camera.driveway" ? 200 : 100,
        },
      ],
    }));
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.porch",
        activeEntityIds: ["camera.porch", "camera.driveway"],
        activeSelectionId: "camera.porch",
        items: [
          {
            entityId: "camera.porch",
            entityIds: ["camera.porch", "camera.driveway"],
            entityLabels: [
              { entityId: "camera.porch", label: "Package camera" },
              { entityId: "camera.driveway", label: "Street camera" },
            ],
            label: "Group A/B",
          },
        ],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(2);
    });
    const firstBadges = [
      ...(activityRoot(module)?.querySelectorAll(".tile") ?? []),
    ].map((tile) => tile.querySelector("wzc-badge")?.textContent?.trim());
    expect(firstBadges).toEqual(["Street camera", "Package camera"]);
  });

  it("downloads review media instead of navigating to the recording", async () => {
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera_optics/reviews/list")
        return { items: reviews };
      if (message.type === "auth/sign_path") {
        return { path: "/alert.mp4?download=true&authSig=signed" };
      }
      return {};
    });
    const api = {
      callWS,
      identity: {},
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const fetchMedia = vi.fn().mockResolvedValue({
      blob: vi.fn().mockResolvedValue(new Blob(["review"])),
      ok: true,
      status: 200,
    } as Partial<Response>);
    vi.stubGlobal("fetch", fetchMedia);
    const createObjectUrl = vi.fn().mockReturnValue("blob:review-download");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectUrl,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectUrl,
    });
    let downloadedFilename: string | undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFilename = this.download;
    });
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    let dispatched = false;
    await vi.waitFor(() => {
      const list = module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
        (HTMLElement & { items: readonly ActivityListItem[] }) | null;
      const item = list?.items[0];
      expect(item).toBeDefined();
      if (!dispatched && list && item) {
        dispatched = true;
        list.dispatchEvent(
          new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
            bubbles: true,
            composed: true,
            detail: { kind: "download", item },
          }),
        );
      }
    });

    await vi.waitFor(
      () => {
        expect(callWS).toHaveBeenCalledWith({
          type: "auth/sign_path",
          path: "/alert.mp4?download=true",
          expires: 3600,
        });
        expect(fetchMedia).toHaveBeenCalledWith(
          "https://ha.local/alert.mp4?download=true&authSig=signed",
          { signal: expect.any(AbortSignal) },
        );
        expect(downloadedFilename).toBe("front-100.mp4");
        expect(revokeObjectUrl).toHaveBeenCalledWith("blob:review-download");
      },
      { timeout: 2_000 },
    );
    module.remove();
  });

  it("opens generated analysis for reviews with complete metadata", async () => {
    const api = {
      callWS: vi.fn().mockResolvedValue({ items: reviews }),
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.presentation = "thumbnail";
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelectorAll(".analysis-title"),
      ).toHaveLength(1);
    });
    const analysisButton =
      activityRoot(module)?.querySelector<HTMLButtonElement>(".analysis-title");
    expect(analysisButton?.textContent).toContain("Resident entering garage");
    expect(analysisButton?.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:creation",
    );
    analysisButton?.click();
    await module.updateComplete;

    const analysisDialog = module.shadowRoot?.querySelector(
      "wzc-review-analysis-dialog",
    );
    await (analysisDialog as LitElement | null)?.updateComplete;
    const dialog = analysisDialog?.shadowRoot?.querySelector("dialog");
    expect(dialog?.classList.contains("card-modal")).toBe(true);
    expect(
      activityRoot(module)?.querySelector("wzc-media-day-header"),
    ).toBeNull();
    expect(dialog?.hasAttribute("open")).toBe(true);
    expect(dialog?.textContent).toContain("AI Analysis");
    expect(dialog?.textContent).toContain(
      "The resident enters the garage and approaches the red car.",
    );
    expect(dialog?.textContent).toContain("98%");
    expect(dialog?.textContent).toContain("Concerns");
    expect(dialog?.textContent).toContain("None");
  });

  it("loads tracking details only after the information control opens", async () => {
    const callWS = vi.fn(
      async (message: { review_id?: string; type: string }) => {
        if (message.type === "camera_optics/reviews/list")
          return { items: reviews };
        if (message.type === "camera_optics/reviews/tracking_details") {
          if (message.review_id === "frigate:review-2") {
            return {
              objects: [
                {
                  end_time: 90,
                  events: [
                    {
                      area: 12000,
                      area_percentage: 3.2,
                      kind: "detected",
                      ratio: 1.1,
                      score: 0.72,
                      timestamp: 80,
                      zones: [],
                    },
                  ],
                  id: "frigate:event-3",
                  label: "cat",
                  start_time: 80,
                  sub_label: null,
                },
              ],
              review_id: "frigate:review-2",
            };
          }
          return {
            objects: [
              {
                end_time: 108,
                events: [
                  {
                    area: 37742,
                    area_percentage: 7.28,
                    kind: "detected",
                    ratio: 0.74,
                    score: 0.56,
                    timestamp: 100,
                    zones: [],
                  },
                  {
                    area: 43860,
                    area_percentage: 8.46,
                    kind: "entered_zone",
                    ratio: 0.67,
                    score: 0.86,
                    timestamp: 103,
                    zones: ["garage"],
                  },
                  {
                    area: 21780,
                    area_percentage: 4.2,
                    kind: "left",
                    ratio: 1.49,
                    score: 0.77,
                    timestamp: 108,
                    zones: [],
                  },
                ],
                id: "frigate:event-1",
                label: "person",
                start_time: 100,
                sub_label: "Resident",
              },
            ],
            review_id: "frigate:review-1",
          };
        }
        return {};
      },
    );
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelectorAll(".review-info"),
      ).toHaveLength(2);
    });
    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({
        type: "camera_optics/reviews/tracking_details",
      }),
    );
    activityRoot(module)
      ?.querySelector<HTMLButtonElement>(".review-info")
      ?.click();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        entity_id: "camera.front",
        review_id: "frigate:review-1",
        type: "camera_optics/reviews/tracking_details",
      });
    });
    await module.updateComplete;
    const tracking = module.shadowRoot?.querySelector(
      "wzc-review-tracking-dialog",
    ) as LitElement | null;
    await tracking?.updateComplete;
    const dialog = tracking?.shadowRoot?.querySelector("dialog");
    expect(dialog?.hasAttribute("open")).toBe(true);
    expect(dialog?.textContent).toContain("Tracking details");
    expect(dialog?.textContent).toContain("Resident entering garage");
    expect(
      [...(dialog?.querySelectorAll(".badges wzc-badge") ?? [])].map((badge) =>
        badge.textContent?.trim(),
      ),
    ).toEqual([
      "Person",
      "Bird",
      "Resident",
      "Northern Mockingbird",
      "American Goldfinch",
      "Alert",
    ]);
    await vi.waitFor(() => {
      expect(dialog?.textContent).toContain("Resident detected");
      expect(dialog?.textContent).toContain("Resident entered garage");
    });
    dialog?.querySelector<HTMLButtonElement>(".lifecycle-event")?.click();
    await tracking?.updateComplete;
    expect(dialog?.textContent).toContain("56%");
    expect(dialog?.textContent).toContain("0.74");
    expect(dialog?.textContent).toContain("37,742px");

    dialog
      ?.querySelector<HTMLButtonElement>(
        'button[aria-label="Close tracking details"]',
      )
      ?.click();
    await module.updateComplete;
    const infoButtons =
      activityRoot(module)?.querySelectorAll<HTMLButtonElement>(".review-info");
    infoButtons?.[1]?.click();
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        entity_id: "camera.front",
        review_id: "frigate:review-2",
        type: "camera_optics/reviews/tracking_details",
      });
    });
    await module.updateComplete;
    const detectionTracking = module.shadowRoot?.querySelector(
      "wzc-review-tracking-dialog",
    ) as LitElement | null;
    await detectionTracking?.updateComplete;
    const detectionDialog =
      detectionTracking?.shadowRoot?.querySelector("dialog");
    expect(
      detectionDialog
        ?.querySelector(".tracking")
        ?.classList.contains("detection"),
    ).toBe(true);
    expect(detectionDialog?.querySelector(".analysis-summary")).toBeNull();
    expect(
      [...(detectionDialog?.querySelectorAll(".badges wzc-badge") ?? [])].map(
        (badge) => badge.textContent?.trim(),
      ),
    ).toEqual(["Cat", "Detection"]);
    await vi.waitFor(() => {
      expect(detectionDialog?.textContent).toContain("Cat detected");
    });
  });

  it("toggles reviewed state through the normalized reviews API", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/reviews/list"
        ? { items: reviews }
        : { reviewed: true },
    );
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelectorAll(".review-state"),
      ).toHaveLength(2);
    });
    expect(
      [
        ...(activityRoot(module)?.querySelectorAll(".review-state-label") ??
          []),
      ].map(({ textContent }) => textContent?.trim()),
    ).toEqual(["Reviewed", "Not reviewed"]);
    const unreviewed = activityRoot(module)?.querySelector<HTMLButtonElement>(
      'button[aria-label="Mark reviewed"]',
    );
    unreviewed?.click();

    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/reviews/set_reviewed",
        entity_id: "camera.front",
        review_id: "frigate:review-2",
        reviewed: true,
      });
      expect(
        activityRoot(module)?.querySelectorAll(".review-state.reviewed"),
      ).toHaveLength(2);
    });
  });

  it("marks an unreviewed review when its video is opened", async () => {
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/reviews/list"
        ? { items: reviews }
        : { reviewed: true },
    );
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        (
          module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
            (HTMLElement & { items: readonly ActivityListItem[] }) | null
        )?.items,
      ).toHaveLength(2);
    });
    const list = module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
      (HTMLElement & { items: readonly ActivityListItem[] }) | null;
    const item = list?.items.find(({ id }) => id === "frigate:review-2");
    if (!item) throw new Error("Expected the unreviewed fixture item.");
    expect(item?.reviewed).toBe(false);
    let snapshotRequest: RecordedMediaRequest | undefined;
    module.addEventListener(RECORDED_MEDIA_OPEN_EVENT, (event) => {
      snapshotRequest = event.detail;
    });

    list?.dispatchEvent(
      new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: {
          kind: "open_media",
          media: "snapshot",
          item: { ...item, snapshotUrl: "/detection.jpg" },
        },
      }),
    );
    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "camera_optics/reviews/set_reviewed" }),
    );
    expect(snapshotRequest?.kind).toBe("snapshot");
    expect(snapshotRequest?.metadata?.duration).toBe(20);
    expect(snapshotRequest?.metadata?.score).toBe(0.79);
    expect(snapshotRequest?.actions?.viewReview).toBeTypeOf("function");

    list?.dispatchEvent(
      new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: { kind: "open_media", media: "video", item },
      }),
    );
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/reviews/set_reviewed",
        entity_id: "camera.front",
        review_id: "frigate:review-2",
        reviewed: true,
      });
      expect(
        list?.items.find(({ id }) => id === "frigate:review-2")?.reviewed,
      ).toBe(true);
    });
  });

  it("does not mark an in-progress review when its video is opened", async () => {
    const inProgress = {
      ...reviews[1],
      end_time: null,
      id: "frigate:review-in-progress",
      reviewed: false,
    };
    const callWS = vi.fn(async (message: { type: string }) =>
      message.type === "camera_optics/reviews/list"
        ? { items: [inProgress] }
        : { reviewed: true },
    );
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        (
          module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
            (HTMLElement & { items: readonly ActivityListItem[] }) | null
        )?.items,
      ).toHaveLength(1);
    });
    const list = module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG) as
      (HTMLElement & { items: readonly ActivityListItem[] }) | null;
    const item = list?.items[0];
    if (!item) throw new Error("Expected the in-progress review fixture.");
    expect(item.inProgress).toBe(true);

    list?.dispatchEvent(
      new CustomEvent(ACTIVITY_LIST_INTENT_EVENT, {
        bubbles: true,
        composed: true,
        detail: { kind: "open_media", media: "video", item },
      }),
    );
    await Promise.resolve();

    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "camera_optics/reviews/set_reviewed" }),
    );
  });

  it("exports both alert and detection reviews through a confirmation", async () => {
    const defaultName = "front 1970-01-01 00:01:35 1970-01-01 00:02:09";
    let resolveCreate: ((value: { export_id: string }) => void) | undefined;
    const create = new Promise<{ export_id: string }>((resolve) => {
      resolveCreate = resolve;
    });
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera_optics/reviews/list")
        return { items: reviews };
      if (message.type === "camera_optics/exports/prepare") {
        return { name: defaultName };
      }
      if (message.type === "camera_optics/exports/create") return create;
      if (message.type === "camera_optics/exports/list") {
        return {
          items: [
            {
              camera: "front",
              created_time: 130,
              download_path: "/export.mp4?download=true",
              entity_id: "camera.front",
              id: "front-export",
              in_progress: false,
              name: "Back yard cat",
              revision: "export-revision",
              thumbnail_path: "/export.webp",
              video_path: "/export.mp4",
            },
          ],
        };
      }
      return { export_id: "front-export", success: true };
    });
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelectorAll<HTMLButtonElement>(
          'button[aria-label="Export review"]',
        ),
      ).toHaveLength(2);
    });
    activityRoot(module)
      ?.querySelector<HTMLButtonElement>('button[aria-label="Export review"]')
      ?.click();
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/exports/prepare",
      entity_id: "camera.front",
      start_time: 95,
      end_time: 129,
    });

    const exportDialog = module.shadowRoot?.querySelector(
      "wzc-review-export-dialog",
    ) as LitElement | null;
    await vi.waitFor(() => {
      expect(exportDialog?.shadowRoot?.querySelector("dialog")?.open).toBe(
        true,
      );
      expect(
        exportDialog?.shadowRoot?.querySelector<HTMLInputElement>("input")
          ?.value,
      ).toBe(defaultName);
    });
    exportDialog?.shadowRoot
      ?.querySelector<HTMLButtonElement>('button[type="button"]')
      ?.click();
    await module.updateComplete;
    expect(
      callWS.mock.calls.some(
        ([message]) => message.type === "camera_optics/exports/create",
      ),
    ).toBe(false);

    const detectionButton = activityRoot(
      module,
    )?.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="Export review"]',
    )[1];
    detectionButton?.click();
    await vi.waitFor(() =>
      expect(exportDialog?.shadowRoot?.querySelector("dialog")?.open).toBe(
        true,
      ),
    );
    const input =
      exportDialog?.shadowRoot?.querySelector<HTMLInputElement>("input");
    if (!input) throw new Error("Expected export title input.");
    input.value = "  Back\u0000\n  yard   cat  ";
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    exportDialog?.shadowRoot
      ?.querySelector<HTMLFormElement>("form")
      ?.dispatchEvent(
        new SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );

    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "camera_optics/exports/create",
        entity_id: "camera.front",
        start_time: 75,
        end_time: 95,
        name: "Back yard cat",
      });
    });
    await vi.waitFor(() => {
      expect(exportDialog?.shadowRoot?.querySelector("dialog")?.open).toBe(
        false,
      );
    });
    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelector(
          ".export-status.progress .export-spinner ha-spinner",
        ),
      ).not.toBeNull();
    });
    resolveCreate?.({ export_id: "front-export" });
    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelector(".export-status.success")
          ?.textContent,
      ).toContain("Export successful");
    });
    module.remove();
  });

  it("loads an existing draft authoritatively when its camera becomes active", async () => {
    const draft = {
      ...reviews[0],
      analysis_concerns: [],
      analysis_description: null,
      analysis_score: null,
      analysis_title: null,
      camera: "driveway",
      clip_url: null,
      end_time: null,
      id: "frigate:review-draft",
      playback_sources: [],
      revision: "draft-revision",
    };
    const callWS = vi.fn(
      async (message: {
        bypass_cache?: boolean;
        entity_id?: string;
        type: string;
      }) => ({
        items:
          message.type === "camera_optics/reviews/list" &&
          message.entity_id === "camera.driveway" &&
          message.bypass_cache === true
            ? [draft]
            : [],
      }),
    );
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    const owner = {};
    const items = [
      { entityId: "camera.front", label: "Front" },
      { entityId: "camera.driveway", label: "Driveway" },
    ];
    selection.publish(
      "camera-module",
      owner,
      { activeEntityId: "camera.front", items },
      vi.fn(),
    );
    await vi.waitFor(() => expect(callWS).toHaveBeenCalled());

    selection.publish(
      "camera-module",
      owner,
      { activeEntityId: "camera.driveway", items },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelector(".in-progress"),
      ).not.toBeNull();
    });
    expect(activityRoot(module)?.querySelector(".actions")).toBeNull();
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        bypass_cache: true,
        entity_id: "camera.driveway",
        type: "camera_optics/reviews/list",
      }),
    );
  });

  it("loads complete calendar and filter metadata before older review tiles", async () => {
    const now = Date.now() / 1000;
    const initial = Array.from({ length: 10 }, (_, index) => ({
      ...reviews[0],
      id: `frigate:recent-${index}`,
      labels: ["person"],
      related_event_ids: [`frigate:event-${index}`],
      revision: `recent-${index}`,
      start_time: now - index,
      sub_labels: [],
    }));
    const older = {
      ...reviews[0],
      id: "frigate:older-cardinal",
      labels: ["bird"],
      related_event_ids: ["frigate:event-cardinal"],
      revision: "older-cardinal",
      start_time: now - 2 * 24 * 60 * 60,
      sub_labels: ["Northern Cardinal"],
    };
    const index = [...initial, older].map(
      ({
        classification,
        id,
        labels,
        related_event_ids,
        reviewed,
        start_time,
        sub_labels,
        zones,
      }) => ({
        classification,
        id,
        labels,
        related_event_ids,
        reviewed,
        start_time,
        sub_labels,
        zones,
      }),
    );
    const callWS = vi.fn((message: Record<string, unknown>) => {
      if (message.summary_only === true)
        return Promise.resolve({ items: index });
      if (message.limit === 50) return Promise.resolve({ items: [older] });
      return Promise.resolve({ items: initial });
    });
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "UTC" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const filterContext = new ActivityFilterContext();
    const dateContext = new MediaDateContext();
    let availableDates: readonly string[] = [];
    dateContext.subscribeAvailableDates("camera.front", (dates) => {
      availableDates = dates;
    });
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.classification = "alerts";
    module.activityFilter = filterContext;
    module.mediaDate = dateContext;
    module.cameraSelection = selection;
    module.historyDays = 5;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => {
      expect(filterContext.stateFor("camera.front").reviews).toHaveLength(11);
      expect(availableDates).toHaveLength(2);
      expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(10);
    });

    // Classification is filtered before the server page limit. It must not
    // trigger loading the entire history before scrolling or a narrower filter.
    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({ limit: 50, summary_only: false }),
    );
    filterContext.toggleLabel("camera.front", "Northern Cardinal");
    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelector(
          '[data-activity-id="frigate:older-cardinal"]',
        ),
      ).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 50, summary_only: false }),
    );
  });

  it("replaces one review tile through new, update, and end notifications", async () => {
    const startTime = Date.now() / 1000;
    const callWS = vi.fn().mockResolvedValue({ items: [] });
    let reviewUpdate: ((payload: unknown) => void) | undefined;
    const api = {
      callWS,
      identity: {},
      locale: { language: "en", time_zone: "server" },
      resolveUrl: (path: string) => `https://ha.local${path}`,
      subscribeMessage: vi.fn(async (callback, message: { type: string }) => {
        if (message.type === "camera_optics/activity/subscribe") {
          reviewUpdate = callback as (payload: unknown) => void;
        }
        return () => undefined;
      }),
    } as unknown as HomeAssistantApi;
    const selection = new CameraSelectionContext();
    const module = document.createElement(REVIEWS_TAG) as ReviewCollection;
    module.api = api;
    module.cameraSelection = selection;
    module.targetModuleId = "camera-module";
    document.body.append(module);
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => expect(reviewUpdate).toBeTypeOf("function"));
    const liveReview = {
      ...reviews[0],
      analysis_description: null,
      analysis_concerns: [],
      analysis_score: null,
      analysis_title: null,
      classification: "detection",
      clip_url: null,
      download_url: null,
      end_time: null,
      id: "frigate:review-live",
      labels: ["person"],
      media_end_time: startTime,
      media_start_time: startTime,
      playback_sources: [],
      preferred_transport: "file",
      revision: "push:new:detection:draft:person",
      snapshot_url: null,
      start_time: startTime,
    };
    reviewUpdate?.({
      cameraName: "front",
      classification: "detection",
      id: "review-live",
      phase: "new",
      review: liveReview,
      topic: "reviews",
    });
    await vi.waitFor(() => {
      expect(activityRoot(module)?.querySelectorAll(".tile")).toHaveLength(1);
      expect(
        activityRoot(module)?.querySelector(".thumbnail-wrap.detection"),
      ).not.toBeNull();
    });

    reviewUpdate?.({
      cameraName: "front",
      classification: "alert",
      id: "review-live",
      phase: "update",
      review: {
        ...liveReview,
        classification: "alert",
        labels: ["person", "package"],
        revision: "push:update:alert:draft:person,package",
      },
      topic: "reviews",
    });
    await vi.waitFor(() => {
      expect(
        [...(activityRoot(module)?.querySelectorAll("wzc-badge") ?? [])].map(
          ({ textContent }) => textContent?.trim(),
        ),
      ).toContain("Package");
      expect(
        activityRoot(module)?.querySelector(".thumbnail-wrap.alert"),
      ).not.toBeNull();
    });

    reviewUpdate?.({
      cameraName: "front",
      classification: "alert",
      id: "review-live",
      phase: "end",
      review: {
        ...liveReview,
        classification: "alert",
        end_time: startTime + 10,
        labels: ["person", "package"],
        media_end_time: startTime + 10,
        revision: "push:end:alert:final:person,package",
      },
      topic: "reviews",
    });
    await vi.waitFor(() => {
      expect(
        activityRoot(module)?.querySelector(".duration")?.textContent,
      ).toBe("10s");
    });
    module.remove();
  });
});

function activityRoot(module: ReviewCollection): ShadowRoot | null | undefined {
  return module.shadowRoot?.querySelector(ACTIVITY_LIST_TAG)?.shadowRoot;
}
