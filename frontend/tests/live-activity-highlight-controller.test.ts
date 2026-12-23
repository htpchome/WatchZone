import type { ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { ReviewItem } from "../src/api/reviews";
import type { ActivityUpdateNotification } from "../src/api/activity-updates";
import { LiveActivityHighlightController } from "../src/stage/activity/live-activity.controller";

const mocks = vi.hoisted(() => ({
  subscribe: vi.fn(),
}));

vi.mock("../src/api/activity-updates", () => ({
  subscribeActivityUpdates: mocks.subscribe,
}));

class TestHost implements ReactiveControllerHost {
  public readonly updateComplete = Promise.resolve(true);
  public readonly requestUpdate = vi.fn();

  public addController(): void {}

  public removeController(): void {}
}

describe("live activity highlight controller", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("restores the previous camera after a sensor clears during a reconnect", async () => {
    let notify:
      ((notification: ActivityUpdateNotification) => void) | undefined;
    mocks.subscribe.mockImplementation(
      async (_api, _entityId, _kind, callback: typeof notify) => {
        notify = callback;
        return () => undefined;
      },
    );
    const callWS = vi.fn();
    const onTakeover = vi.fn();
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.previous",
        api: { identity: {}, callWS } as unknown as HomeAssistantApi,
        entityIds: ["camera.front"],
        highlightMode: "both",
        onTakeover,
        startTakeoverEnabled: true,
        takeoverMode: "alerts",
      }),
    );
    controller.hostConnected();
    const message = { cameraName: "front", topic: "reviews" } as const;
    notify?.({
      ...message,
      id: "sensor-alert",
      sensor: true,
      phase: "new",
      classification: "alert",
    });
    expect(onTakeover).toHaveBeenLastCalledWith("camera.front");
    expect(controller.reviewsFor("camera.front")).toEqual([]);
    notify?.({ ...message, sensorActiveIds: [] });
    expect(onTakeover).toHaveBeenLastCalledWith("camera.previous");
    expect(controller.hasActivity("camera.front")).toBe(false);
    expect(callWS).not.toHaveBeenCalled();
    controller.hostDisconnected();
  });

  it("queries overlapping classifications without coupling live policy to outline priority", async () => {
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
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        api: { identity: {} } as HomeAssistantApi,
        entityIds: ["camera.front"],
        highlightMode: "both",
        onTakeover: () => undefined,
        startTakeoverEnabled: false,
        takeoverMode: "off",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    for (const classification of ["detection", "alert"] as const)
      notify?.({
        cameraName: "front",
        classification,
        id: classification,
        phase: "new",
        topic: "reviews",
      });
    expect(controller.classifications.get("camera.front")).toBe("alert");
    expect(controller.hasActivity("camera.front", "detection")).toBe(true);
    expect(controller.hasActivity("camera.front", "alert")).toBe(true);
    expect(controller.hasActivity("camera.front")).toBe(true);
    notify?.({
      cameraName: "front",
      id: "alert",
      phase: "end",
      topic: "reviews",
    });
    expect(controller.hasActivity("camera.front", "alert")).toBe(false);
    expect(controller.hasActivity("camera.front", "detection")).toBe(true);
    notify?.({
      cameraName: "front",
      id: "detection",
      phase: "end",
      topic: "reviews",
    });
    expect(controller.hasActivity("camera.front")).toBe(false);
    expect(controller.hasActivity("camera.other")).toBe(false);
    controller.hostDisconnected();
  });

  it("shows draft activity immediately, promotes it, and clears it on end", async () => {
    let notify:
      ((notification: ActivityUpdateNotification) => void) | undefined;
    const unsubscribe = vi.fn();
    mocks.subscribe.mockImplementation(
      async (
        _api: HomeAssistantApi,
        _entityId: string,
        _kind: string,
        callback: (notification: ActivityUpdateNotification) => void,
      ) => {
        notify = callback;
        return unsubscribe;
      },
    );
    const host = new TestHost();
    const api = { identity: {} } as HomeAssistantApi;
    const context = {
      activeEntityId: "camera.front",
      api,
      entityIds: ["camera.front"],
      highlightMode: "both" as const,
      onTakeover: vi.fn(),
      startTakeoverEnabled: false,
      takeoverMode: "both" as const,
    };
    const controller = new LiveActivityHighlightController(host, () => context);

    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    expect(mocks.subscribe).toHaveBeenCalledWith(
      api,
      "camera.front",
      "reviews",
      expect.any(Function),
      true,
    );

    notify?.({
      cameraName: "front",
      classification: "detection",
      id: "review-1",
      phase: "new",
      topic: "reviews",
    });
    expect(controller.classification).toBe("detection");

    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "update",
      topic: "reviews",
    });
    expect(controller.classification).toBe("alert");

    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "end",
      topic: "reviews",
    });
    expect(controller.classification).toBeUndefined();

    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "update",
      topic: "reviews",
    });
    expect(controller.classification).toBeUndefined();

    controller.hostDisconnected();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("reconciles a missed end notification from authoritative review state", async () => {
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
        return vi.fn();
      },
    );
    const callWS = vi.fn().mockResolvedValue({
      items: [{ end_time: 101, id: "frigate-main:review-1" }],
    });
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.front",
        api: { callWS, identity: {} } as unknown as HomeAssistantApi,
        entityIds: ["camera.front"],
        highlightMode: "both",
        onTakeover: vi.fn(),
        startTakeoverEnabled: false,
        takeoverMode: "both",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    vi.useFakeTimers();

    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "new",
      review: review(),
      topic: "reviews",
    });
    expect(controller.classifications.get("camera.front")).toBe("alert");

    await vi.advanceTimersByTimeAsync(5_000);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        bypass_cache: true,
        entity_id: "camera.front",
        limit: 10,
        summary_only: true,
        type: "camera_optics/reviews/list",
      }),
    );
    expect(controller.classification).toBeUndefined();
    expect(controller.classifications.size).toBe(0);

    controller.hostDisconnected();
  });

  it("retains takeover across reconnect and clears it after an ended review", async () => {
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
        return vi.fn();
      },
    );
    const callWS = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ end_time: null, id: "frigate-main:review-1" }],
      })
      .mockResolvedValueOnce({
        items: [{ end_time: 105, id: "frigate-main:review-1" }],
      });
    const api = { callWS, identity: {} } as unknown as HomeAssistantApi;
    const onTakeover = vi.fn();
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.front",
        api,
        entityIds: ["camera.front"],
        highlightMode: "both",
        onTakeover,
        startTakeoverEnabled: true,
        takeoverMode: "both",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));
    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "new",
      review: review(),
      topic: "reviews",
    });
    expect(controller.classification).toBe("alert");

    controller.hostDisconnected();
    expect(controller.classification).toBe("alert");
    controller.hostConnected();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(1));
    expect(controller.classification).toBe("alert");

    controller.hostDisconnected();
    expect(controller.classification).toBe("alert");
    controller.hostConnected();

    await vi.waitFor(() => expect(controller.classification).toBeUndefined());
    expect(onTakeover).toHaveBeenLastCalledWith("camera.front");
    controller.hostDisconnected();
  });

  it("keeps the strongest remaining review and ignores event notifications", async () => {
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
        return vi.fn();
      },
    );
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.front",
        api: { identity: {} } as HomeAssistantApi,
        entityIds: ["camera.front"],
        highlightMode: "both",
        onTakeover: vi.fn(),
        startTakeoverEnabled: false,
        takeoverMode: "both",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));

    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "event-1",
      phase: "new",
      topic: "events",
    });
    expect(controller.classification).toBeUndefined();

    for (const [id, classification] of [
      ["review-1", "detection"],
      ["review-2", "alert"],
    ] as const) {
      notify?.({
        cameraName: "front",
        classification,
        id,
        phase: "new",
        topic: "reviews",
      });
    }
    expect(controller.classification).toBe("alert");
    notify?.({
      cameraName: "front",
      classification: "alert",
      id: "review-2",
      phase: "end",
      topic: "reviews",
    });
    expect(controller.classification).toBe("detection");
  });

  it("retains active review state while another camera is selected", async () => {
    const callbacks = new Map<
      string,
      (notification: ActivityUpdateNotification) => void
    >();
    mocks.subscribe.mockImplementation(
      async (
        _api: HomeAssistantApi,
        entityId: string,
        _kind: string,
        callback: (notification: ActivityUpdateNotification) => void,
      ) => {
        callbacks.set(entityId, callback);
        return vi.fn();
      },
    );
    const host = new TestHost();
    const context = {
      activeEntityId: "camera.front",
      api: { identity: {} } as HomeAssistantApi,
      entityIds: ["camera.front", "camera.driveway"],
      highlightMode: "both" as const,
      onTakeover: vi.fn(),
      startTakeoverEnabled: false,
      takeoverMode: "both" as const,
    };
    const controller = new LiveActivityHighlightController(host, () => context);
    controller.hostConnected();
    await vi.waitFor(() => expect(callbacks.size).toBe(2));

    const draft = review();
    callbacks.get("camera.front")?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "new",
      review: draft,
      topic: "reviews",
    });
    expect(controller.classification).toBe("alert");
    expect(controller.reviewsFor("camera.front")).toEqual([draft]);

    context.activeEntityId = "camera.driveway";
    controller.hostUpdate();
    expect(controller.classification).toBeUndefined();
    expect(controller.reviewsFor("camera.front")).toEqual([draft]);
    context.activeEntityId = "camera.front";
    controller.hostUpdate();
    expect(controller.classification).toBe("alert");

    context.activeEntityId = "camera.driveway";
    controller.hostUpdate();
    callbacks.get("camera.front")?.({
      cameraName: "front",
      classification: "alert",
      id: "review-1",
      phase: "end",
      topic: "reviews",
    });
    context.activeEntityId = "camera.front";
    controller.hostUpdate();
    expect(controller.classification).toBeUndefined();
    expect(controller.reviewsFor("camera.front")).toEqual([]);
  });

  it("keeps the current takeover until it ends, then advances and restores", async () => {
    const callbacks = new Map<
      string,
      (notification: ActivityUpdateNotification) => void
    >();
    mocks.subscribe.mockImplementation(
      async (
        _api: HomeAssistantApi,
        entityId: string,
        _kind: string,
        callback: (notification: ActivityUpdateNotification) => void,
      ) => {
        callbacks.set(entityId, callback);
        return vi.fn();
      },
    );
    const onTakeover = vi.fn();
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.front",
        api: { identity: {} } as HomeAssistantApi,
        entityIds: ["camera.front", "camera.driveway", "camera.garage"],
        highlightMode: "both",
        onTakeover,
        startTakeoverEnabled: true,
        takeoverMode: "both",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(callbacks.size).toBe(3));

    callbacks.get("camera.driveway")?.({
      cameraName: "driveway",
      classification: "detection",
      id: "review-1",
      phase: "new",
      topic: "reviews",
    });
    callbacks.get("camera.garage")?.({
      cameraName: "garage",
      classification: "alert",
      id: "review-2",
      phase: "new",
      topic: "reviews",
    });
    expect(onTakeover.mock.calls).toEqual([["camera.driveway"]]);
    expect(controller.classifications).toEqual(
      new Map([
        ["camera.driveway", "detection"],
        ["camera.garage", "alert"],
      ]),
    );

    callbacks.get("camera.driveway")?.({
      cameraName: "driveway",
      classification: "detection",
      id: "review-1",
      phase: "end",
      topic: "reviews",
    });
    callbacks.get("camera.garage")?.({
      cameraName: "garage",
      classification: "alert",
      id: "review-2",
      phase: "end",
      topic: "reviews",
    });
    expect(onTakeover.mock.calls).toEqual([
      ["camera.driveway"],
      ["camera.garage"],
      ["camera.front"],
    ]);
  });

  it("lets a manual camera choice override takeover without hiding activity", async () => {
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
        return vi.fn();
      },
    );
    const onTakeover = vi.fn();
    const controller = new LiveActivityHighlightController(
      new TestHost(),
      () => ({
        activeEntityId: "camera.front",
        api: { identity: {} } as HomeAssistantApi,
        entityIds: ["camera.front", "camera.driveway"],
        highlightMode: "both",
        onTakeover,
        startTakeoverEnabled: true,
        takeoverMode: "both",
      }),
    );
    controller.hostConnected();
    await vi.waitFor(() => expect(notify).toBeTypeOf("function"));

    notify?.({
      cameraName: "driveway",
      classification: "alert",
      id: "review-1",
      phase: "new",
      topic: "reviews",
    });
    controller.userSelected("camera.front");
    expect(controller.classifications.get("camera.driveway")).toBe("alert");
    notify?.({
      cameraName: "driveway",
      classification: "alert",
      id: "review-1",
      phase: "end",
      topic: "reviews",
    });
    expect(onTakeover).toHaveBeenCalledTimes(1);

    notify?.({
      cameraName: "driveway",
      classification: "detection",
      id: "review-2",
      phase: "new",
      topic: "reviews",
    });
    expect(onTakeover).toHaveBeenLastCalledWith("camera.driveway");
  });
});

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
