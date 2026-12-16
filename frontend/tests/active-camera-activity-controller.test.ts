import type { ReactiveControllerHost } from "lit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { ReviewItem } from "../src/api/reviews";
import type { ActivityUpdateNotification } from "../src/api/activity-updates";
import { ActiveCameraActivityController } from "../src/stage/activity/active-camera-activity.controller";
import { CameraSelectionContext } from "../src/stage/camera-selection-context";

const mocks = vi.hoisted(() => ({ subscribe: vi.fn() }));

vi.mock("../src/api/activity-updates", () => ({
  subscribeActivityUpdates: mocks.subscribe,
}));

class TestHost implements ReactiveControllerHost {
  public readonly updateComplete = Promise.resolve(true);
  public readonly requestUpdate = vi.fn();

  public addController(): void {}

  public removeController(): void {}
}

describe("active camera activity controller", () => {
  beforeEach(() => {
    mocks.subscribe.mockResolvedValue(() => undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("combines the physical members of all camera selections without reloading on a slide change", async () => {
    const selection = new CameraSelectionContext();
    const owner = {};
    const api = {} as HomeAssistantApi;
    const now = Date.now() / 1000;
    const fetch = vi.fn(async (_api: HomeAssistantApi, entityId: string) =>
      page([
        review({
          id: entityId,
          start_time: now - (entityId === "camera.secondary" ? 1 : 2),
        }),
      ]),
    );
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api,
        allCameras: true,
        cameraSelection: selection,
        historyDays: 5,
        minimumPageSize: 13,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    const items = [
      { entityId: "camera.front", label: "Front" },
      {
        entityId: "group.back",
        entityIds: ["camera.back", "camera.secondary"],
        label: "Back group",
      },
    ];
    controller.hostConnected();
    selection.publish(
      "camera-module",
      owner,
      { activeEntityId: "camera.front", items },
      vi.fn(),
    );
    await vi.waitFor(() => expect(controller.items).toHaveLength(3));
    expect(fetch.mock.calls.map(([, entityId]) => entityId)).toEqual([
      "camera.front",
      "camera.back",
      "camera.secondary",
    ]);
    expect(fetch).toHaveBeenCalledWith(
      api,
      "camera.back",
      expect.objectContaining({ limit: 13 }),
    );
    expect(controller.items[0]?.id).toBe("camera.secondary");
    expect(controller.entityIdFor("camera.secondary")).toBe("camera.secondary");
    selection.publish(
      "camera-module",
      owner,
      {
        activeEntityId: "camera.back",
        activeEntityIds: ["camera.back", "camera.secondary"],
        activeSelectionId: "group.back",
        items,
      },
      vi.fn(),
    );
    expect(fetch).toHaveBeenCalledTimes(3);
    controller.hostDisconnected();
  });

  it("coalesces notification bursts without starving reconciliation", async () => {
    vi.useFakeTimers();
    let notify: (() => void) | undefined;
    mocks.subscribe.mockImplementation(
      async (
        _api: HomeAssistantApi,
        _entityId: string,
        _kind: string,
        callback: () => void,
      ) => {
        notify = callback;
        return () => undefined;
      },
    );
    const fetch = vi.fn().mockResolvedValue(page([]));
    const selection = new CameraSelectionContext();
    const api = {} as HomeAssistantApi;
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(controller.loading).toBe(false));

    const baselineCalls = fetch.mock.calls.length;
    notify?.();
    expect(fetch).toHaveBeenCalledTimes(baselineCalls + 1);
    for (let index = 0; index < 10; index += 1) notify?.();
    expect(fetch).toHaveBeenCalledTimes(baselineCalls + 1);
    await vi.waitFor(() =>
      expect(fetch).toHaveBeenCalledTimes(baselineCalls + 2),
    );

    await vi.advanceTimersByTimeAsync(1_500);
    expect(fetch).toHaveBeenCalledTimes(baselineCalls + 3);

    controller.hostDisconnected();
  });

  it("renders pushed draft state immediately and retains it across camera navigation", async () => {
    let notify:
      ((notification: ActivityUpdateNotification) => void) | undefined;
    mocks.subscribe.mockImplementation(
      async (
        _api: HomeAssistantApi,
        _entityId: string,
        _kind: string,
        callback: (notification: ActivityUpdateNotification) => void,
      ) => {
        notify = callback;
        return () => undefined;
      },
    );
    const selection = new CameraSelectionContext();
    const draft = {
      id: "frigate-main:review-1",
      revision: "push:new",
      start_time: Date.now() / 1000,
    };
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      vi.fn().mockResolvedValue(page([])),
      vi.fn(),
      "reviews",
      (notification) =>
        notification.review
          ? {
              id: notification.review.id,
              revision: notification.review.revision,
              start_time: notification.review.start_time,
            }
          : undefined,
    );
    controller.hostConnected();
    const selectionOwner = {};
    const publish = (activeEntityId: string) =>
      selection.publish(
        "camera-module",
        selectionOwner,
        {
          activeEntityId,
          items: [
            { entityId: "camera.front", label: "Front" },
            { entityId: "camera.driveway", label: "Driveway" },
          ],
        },
        vi.fn(),
      );
    publish("camera.front");
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));

    notify?.({
      cameraName: "front",
      id: "review-1",
      phase: "new",
      review: draft,
      topic: "reviews",
    } as ActivityUpdateNotification);
    expect(controller.items).toEqual([draft]);

    publish("camera.driveway");
    expect(controller.items).toEqual([]);
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    publish("camera.front");
    expect(controller.items).toEqual([draft]);
    controller.hostDisconnected();
  });

  it("seeds a draft received before the takeover camera settles", async () => {
    const selection = new CameraSelectionContext();
    const draft = review({
      camera: "driveway",
      classification: "detection",
      id: "frigate-main:review-2",
      revision: "push:new:detection:draft",
    });
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      vi.fn().mockResolvedValue(page([])),
      vi.fn(),
      "reviews",
      (notification) => notification.review,
      (state) => state.activeReviews ?? [],
    );
    controller.hostConnected();
    const owner = {};
    const items = [
      { entityId: "camera.front", label: "Front" },
      { entityId: "camera.driveway", label: "Driveway" },
    ];

    selection.publish(
      "camera-module",
      owner,
      { activeEntityId: "camera.front", items, settled: true },
      vi.fn(),
    );
    selection.publish(
      "camera-module",
      owner,
      {
        activeEntityId: "camera.driveway",
        activeReviews: [draft],
        items,
        settled: false,
      },
      vi.fn(),
    );
    expect(controller.items).toEqual([]);

    selection.publish(
      "camera-module",
      owner,
      {
        activeEntityId: "camera.driveway",
        activeReviews: [draft],
        items,
        settled: true,
      },
      vi.fn(),
    );
    expect(controller.items).toEqual([draft]);
    controller.hostDisconnected();
  });

  it("defers camera-specific loading until carousel selection settles", async () => {
    const fetch = vi.fn(async (_api: HomeAssistantApi, entityId: string) =>
      page([
        {
          id: `${entityId}:review`,
          revision: "loaded",
          start_time: Date.now() / 1000,
        },
      ]),
    );
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    const owner = {};
    const items = [
      { entityId: "camera.front", label: "Front" },
      { entityId: "camera.driveway", label: "Driveway" },
    ];
    const publish = (activeEntityId: string, settled: boolean) =>
      selection.publish(
        "camera-module",
        owner,
        { activeEntityId, items, settled },
        vi.fn(),
      );

    publish("camera.front", true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    await vi.waitFor(() =>
      expect(controller.items[0]?.id).toBe("camera.front:review"),
    );

    publish("camera.driveway", false);
    expect(fetch).toHaveBeenCalledOnce();
    expect(controller.items[0]?.id).toBe("camera.front:review");

    publish("camera.driveway", true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      "camera.driveway",
      expect.objectContaining({ bypassCache: true, limit: 10 }),
    );
    await vi.waitFor(() =>
      expect(controller.items[0]?.id).toBe("camera.driveway:review"),
    );
    controller.hostDisconnected();
  });

  it("retains only the newest first-paint rows for inactive cameras", async () => {
    const now = Date.now() / 1000;
    const loaded = Array.from({ length: 25 }, (_, index) => ({
      id: `front:${index}`,
      revision: "loaded",
      start_time: now - index,
    }));
    const fetch = vi.fn(async (_api: HomeAssistantApi, entityId: string) =>
      page(entityId === "camera.front" ? loaded : []),
    );
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 10,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    const owner = {};
    const publish = (activeEntityId: string) =>
      selection.publish(
        "camera-module",
        owner,
        {
          activeEntityId,
          items: [
            { entityId: "camera.front", label: "Front" },
            { entityId: "camera.back", label: "Back" },
          ],
        },
        vi.fn(),
      );

    publish("camera.front");
    await vi.waitFor(() => expect(controller.items).toHaveLength(25));
    publish("camera.back");
    publish("camera.front");
    expect(controller.items).toHaveLength(10);
    expect(controller.items.map(({ id }) => id)).toEqual(
      loaded.slice(0, 10).map(({ id }) => id),
    );
    controller.hostDisconnected();
  });

  it("reconciles within five seconds when the push transport is silent", async () => {
    vi.useFakeTimers();
    const item = {
      id: "frigate-main:review-1",
      revision: "draft",
      start_time: Date.now() / 1000,
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([item]));
    const selection = new CameraSelectionContext();
    const host = new TestHost();
    const api = {} as HomeAssistantApi;
    const controller = new ActiveCameraActivityController(
      host,
      () => ({
        api,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

    await vi.advanceTimersByTimeAsync(5_000);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    expect(controller.items).toEqual([item]);
    expect(fetch).toHaveBeenLastCalledWith(
      api,
      "camera.front",
      expect.objectContaining({ bypassCache: true, limit: 10 }),
    );
    controller.hostDisconnected();
  });

  it("exposes an immediate authoritative refresh for draft media", async () => {
    const now = Date.now() / 1000;
    let mediaReady = false;
    const fetch = vi.fn(async () =>
      page([
        {
          id: "front:draft",
          revision: mediaReady ? "ready" : "draft",
          start_time: now,
        },
      ]),
    );
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 3,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(controller.items[0]?.revision).toBe("draft"));

    mediaReady = true;
    await controller.refresh();

    expect(controller.items[0]?.revision).toBe("ready");
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.hostDisconnected();
  });

  it("loads and merges activity for every camera in a grouped scope", async () => {
    const now = Date.now() / 1000;
    const fetch = vi.fn(async (_api: HomeAssistantApi, entityId: string) =>
      page([
        {
          id: `${entityId}:review`,
          revision: "loaded",
          start_time: entityId === "camera.driveway" ? now : now - 1,
        },
      ]),
    );
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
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

    await vi.waitFor(() => expect(controller.items).toHaveLength(2));
    expect(fetch).toHaveBeenCalledWith(
      expect.anything(),
      "camera.porch",
      expect.objectContaining({ limit: 10 }),
    );
    expect(fetch).toHaveBeenCalledWith(
      expect.anything(),
      "camera.driveway",
      expect.objectContaining({ limit: 10 }),
    );
    expect(controller.activeCameraLabel).toBe("Group A/B");
    expect(controller.items.map(({ id }) => id)).toEqual([
      "camera.driveway:review",
      "camera.porch:review",
    ]);
    expect(controller.cameraLabelFor("camera.driveway:review")).toBe(
      "Street camera",
    );
    expect(controller.cameraLabelFor("camera.porch:review")).toBe(
      "Package camera",
    );
    controller.hostDisconnected();
    expect(controller.cameraLabelFor("camera.driveway:review")).toBeUndefined();
  });

  it("keeps the available group member when its companion request fails", async () => {
    const onError = vi.fn();
    const fetch = vi.fn(async (_api: HomeAssistantApi, entityId: string) => {
      if (entityId === "camera.driveway") throw new Error("unavailable");
      return page([
        {
          id: "porch-review",
          revision: "loaded",
          start_time: Date.now() / 1000,
        },
      ]);
    });
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      onError,
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.porch",
        activeEntityIds: ["camera.porch", "camera.driveway"],
        activeSelectionId: "camera.porch",
        items: [{ entityId: "camera.porch", label: "Group A/B" }],
      },
      vi.fn(),
    );

    await vi.waitFor(() => expect(controller.items).toHaveLength(1));
    expect(controller.items[0]?.id).toBe("porch-review");
    expect(onError).not.toHaveBeenCalled();
    controller.hostDisconnected();
  });

  it("loads one bounded older page only when requested", async () => {
    const now = Date.now() / 1000;
    const newest = {
      id: "front:newest",
      revision: "newest",
      start_time: now,
    };
    const older = {
      id: "front:older",
      revision: "older",
      start_time: now - 60,
    };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page([newest], true, now - 1))
      .mockResolvedValueOnce(page([older]));
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        targetModuleId: "camera-module",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(controller.items).toEqual([newest]));
    expect(controller.hasMore).toBe(true);
    expect(fetch).toHaveBeenCalledOnce();

    await controller.loadMore();

    expect(controller.items).toEqual([newest, older]);
    expect(controller.hasMore).toBe(false);
    expect(fetch).toHaveBeenLastCalledWith(
      expect.anything(),
      "camera.front",
      expect.objectContaining({ before: now - 1, limit: 50 }),
    );
    controller.hostDisconnected();
  });

  it("loads and retains exact historical-date pages outside the default window", async () => {
    const query: { selectedDate?: string } = {};
    const historical = Array.from({ length: 10 }, (_, index) =>
      review({
        id: `historical-${index}`,
        revision: `historical-${index}`,
        start_time: 100 - index,
      }),
    );
    const oldest = review({
      id: "historical-oldest",
      revision: "historical-oldest",
      start_time: 80,
    });
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page(historical, true, 91))
      .mockResolvedValueOnce(page([oldest]));
    const selection = new CameraSelectionContext();
    const controller = new ActiveCameraActivityController(
      new TestHost(),
      () => ({
        api: {} as HomeAssistantApi,
        cameraSelection: selection,
        historyDays: 5,
        selectedDate: query.selectedDate,
        targetModuleId: "camera-module",
        timezone: "America/Chicago",
      }),
      fetch,
      vi.fn(),
      "reviews",
    );
    controller.hostConnected();
    selection.publish(
      "camera-module",
      {},
      {
        activeEntityId: "camera.front",
        items: [{ entityId: "camera.front", label: "Front" }],
      },
      vi.fn(),
    );
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

    query.selectedDate = "1970-01-01";
    controller.hostUpdate();
    await vi.waitFor(() => expect(controller.items).toHaveLength(10));
    expect(fetch).toHaveBeenLastCalledWith(
      expect.anything(),
      "camera.front",
      expect.objectContaining({
        selectedDate: "1970-01-01",
        timezone: "America/Chicago",
      }),
    );

    await controller.loadMore();

    expect(controller.items).toHaveLength(11);
    expect(controller.items.at(-1)?.id).toBe("historical-oldest");
    controller.hostDisconnected();
  });
});

function page<T>(items: readonly T[], hasMore = false, nextBefore?: number) {
  return {
    hasMore,
    items,
    ...(nextBefore !== undefined ? { nextBefore } : {}),
  };
}

function review(overrides: Partial<ReviewItem> = {}): ReviewItem {
  const now = Date.now() / 1000;
  return {
    analysis_description: null,
    analysis_concerns: [],
    analysis_score: null,
    analysis_title: null,
    camera: "front",
    classification: "alert",
    clip_url: null,
    end_time: null,
    id: "frigate-main:review-1",
    labels: ["person"],
    media_end_time: now,
    media_start_time: now - 1,
    playback_sources: [],
    preferred_transport: "file",
    preview_url: null,
    related_event_ids: [],
    reviewed: false,
    revision: "push:new:alert:draft",
    score: null,
    snapshot_url: null,
    start_time: now - 1,
    sub_labels: [],
    thumbnail_url: null,
    zones: [],
    ...overrides,
  };
}
