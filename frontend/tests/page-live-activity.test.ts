import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import type { ActivityUpdateNotification } from "../src/api/activity-updates";
import type { LiveActivityHighlightContext } from "../src/stage/activity/live-activity.controller";
import {
  PageLiveActivityController,
  SharedLiveActivitySession,
} from "../src/stage/activity/page-live-activity.controller";
import {
  StageLiveActivityContext,
  StageLiveActivityRegistry,
} from "../src/stage/live-activity-context";

const mocks = vi.hoisted(() => ({ subscribe: vi.fn() }));
vi.mock("../src/api/activity-updates", () => ({
  subscribeActivityUpdates: mocks.subscribe,
}));

function setup() {
  const notifications = new Map<
    string,
    (value: ActivityUpdateNotification) => void
  >();
  const unsubscribe = vi.fn();
  mocks.subscribe.mockImplementation(
    async (
      _api: HomeAssistantApi,
      entityId: string,
      _kind: string,
      notify: (value: ActivityUpdateNotification) => void,
    ) => {
      notifications.set(entityId, notify);
      return unsubscribe;
    },
  );
  const api = {
    identity: {},
    callWS: vi.fn(async () => ({ items: [] })),
  } as unknown as HomeAssistantApi;
  const navigation = {
    openCamera: vi.fn(() => true),
    openPreview: vi.fn(() => true),
  };
  const session = new SharedLiveActivitySession(navigation);
  const sessions = [session];
  const context = (
    page: "camera" | "preview",
    overrides: Partial<LiveActivityHighlightContext> = {},
  ): LiveActivityHighlightContext => ({
    api,
    entityIds: ["camera.one", "camera.two"],
    highlightMode: "both",
    takeoverMode: page === "preview" ? "alerts" : "off",
    startTakeoverEnabled: page === "preview",
    onTakeover: vi.fn(),
    onTakeoverEnd: () => false,
    ...overrides,
  });
  const bind = (page: "camera" | "preview", value = context(page)) => {
    const owner = {};
    const changed = vi.fn();
    session.attach({ owner, page, context: () => value, changed });
    return { owner, changed, value };
  };
  const notify = (
    entityId: string,
    id: string,
    phase: "new" | "update" | "end",
  ) =>
    notifications.get(entityId)?.({
      topic: "reviews",
      cameraName: entityId,
      id,
      phase,
      classification: "alert",
    });
  session.connect();
  return {
    api,
    session,
    sessions,
    notifications,
    navigation,
    unsubscribe,
    context,
    bind,
    notify,
  };
}

describe("page-shared live activity", () => {
  afterEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it("does not reattach a disconnected page during a queued Lit update", async () => {
    const f = setup();
    const context = new StageLiveActivityContext(f.navigation);
    context.connect();
    const changed = vi.fn();
    const facade = new PageLiveActivityController(
      {
        addController: () => undefined,
        removeController: () => undefined,
        requestUpdate: changed,
        updateComplete: Promise.resolve(true),
      },
      () => f.context("preview"),
      () => context,
      "preview",
    );
    facade.hostConnected();
    await vi.waitFor(() => expect(f.notifications.size).toBe(2));
    facade.hostDisconnected();
    facade.hostUpdate();
    changed.mockClear();
    f.notify("camera.one", "late", "new");
    expect(changed).not.toHaveBeenCalled();
    expect(f.navigation.openCamera).not.toHaveBeenCalled();
    context.disconnect();
    f.session.disconnect();
  });

  it("keeps FIFO and returns to All after the queue ends without retaining the old page", async () => {
    const f = setup();
    const preview = f.bind("preview");
    await vi.waitFor(() => expect(f.notifications.size).toBe(2));
    f.notify("camera.one", "one", "new");
    f.notify("camera.two", "two", "new");
    expect(f.navigation.openCamera).toHaveBeenCalledExactlyOnceWith(
      "camera.one",
    );
    f.session.detach(preview.owner);
    preview.changed.mockClear();
    const camera = f.bind("camera");
    expect(f.session.takeoverMode).toBe("alerts");
    expect(mocks.subscribe).toHaveBeenCalledTimes(2);
    f.notify("camera.one", "one", "end");
    expect(camera.value.onTakeover).toHaveBeenCalledWith("camera.two");
    expect(f.navigation.openPreview).not.toHaveBeenCalled();
    f.notify("camera.two", "two", "end");
    expect(f.navigation.openPreview).toHaveBeenCalledOnce();
    expect(preview.changed).not.toHaveBeenCalled();
    f.session.disconnect();
  });

  it("manual All navigation suppresses ongoing reviews while allowing a fresh alert", async () => {
    const f = setup();
    const preview = f.bind("preview");
    await vi.waitFor(() => expect(f.notifications.size).toBe(2));
    f.notify("camera.one", "ongoing", "new");
    f.session.detach(preview.owner);
    const camera = f.bind("camera");
    f.session.userNavigated();
    f.session.detach(camera.owner);
    f.bind("preview");
    f.notify("camera.one", "ongoing", "update");
    expect(f.navigation.openCamera).toHaveBeenCalledOnce();
    f.notify("camera.two", "fresh", "new");
    expect(f.navigation.openCamera).toHaveBeenLastCalledWith("camera.two");
    expect(f.navigation.openCamera).toHaveBeenCalledTimes(2);
    f.session.disconnect();
  });

  it("restores the main policy after a manual camera override finishes its later queue", async () => {
    const f = setup();
    const preview = f.bind("preview");
    await vi.waitFor(() => expect(f.notifications.size).toBe(2));
    f.notify("camera.one", "ongoing", "new");
    f.session.detach(preview.owner);
    const camera = f.bind("camera");
    f.session.userSelected("camera.two");
    f.notify("camera.one", "fresh", "new");
    expect(camera.value.onTakeover).toHaveBeenLastCalledWith("camera.one");
    f.notify("camera.one", "fresh", "end");
    expect(camera.value.onTakeover).toHaveBeenLastCalledWith("camera.two");
    expect(f.navigation.openPreview).not.toHaveBeenCalled();
    expect(f.session.takeoverMode).toBe("off");
    f.session.update();
    expect(f.session.controller.takeoverEnabled).toBe(false);
    f.session.disconnect();
  });

  for (const change of ["api", "cameras"] as const)
    it(`invalidates Preview continuation when ${change} changes`, async () => {
      const f = setup();
      const preview = f.bind("preview");
      await vi.waitFor(() => expect(f.notifications.size).toBe(2));
      f.notify("camera.one", "one", "new");
      const oldNotify = f.notifications.get("camera.one")!;
      f.session.detach(preview.owner);
      f.bind(
        "camera",
        f.context(
          "camera",
          change === "api"
            ? { api: { ...f.api, identity: {} } as HomeAssistantApi }
            : { entityIds: ["camera.one"] },
        ),
      );
      await vi.waitFor(() => expect(f.unsubscribe).toHaveBeenCalledTimes(2));
      expect(f.session.takeoverMode).toBe("off");
      oldNotify({
        topic: "reviews",
        cameraName: "camera.one",
        id: "one",
        phase: "end",
      });
      expect(f.navigation.openPreview).not.toHaveBeenCalled();
      f.session.disconnect();
    });

  it("keeps independent Camera module channels isolated and retires removed sessions", async () => {
    const f = setup();
    const registry = new StageLiveActivityRegistry(
      {
        addController: () => undefined,
        removeController: () => undefined,
        requestUpdate: () => undefined,
        updateComplete: Promise.resolve(true),
      },
      f.navigation,
    );
    registry.hostConnected();
    const first = registry
      .channel("first")
      .session((nav) => new SharedLiveActivitySession(nav));
    const second = registry
      .channel("second")
      .session((nav) => new SharedLiveActivitySession(nav));
    expect(first).not.toBe(second);
    expect(
      registry.channel("first").session(() => {
        throw new Error("must reuse");
      }),
    ).toBe(first);
    first.attach({
      owner: {},
      page: "camera",
      context: () => f.context("camera", { entityIds: ["camera.one"] }),
      changed: vi.fn(),
    });
    second.attach({
      owner: {},
      page: "camera",
      context: () => f.context("camera", { entityIds: ["camera.two"] }),
      changed: vi.fn(),
    });
    await vi.waitFor(() => expect(mocks.subscribe).toHaveBeenCalledTimes(2));
    registry.retain(new Set(["second"]));
    expect(f.unsubscribe).toHaveBeenCalledOnce();
    registry.retain(new Set());
    expect(f.unsubscribe).toHaveBeenCalledTimes(2);
    registry.hostDisconnected();
    f.session.disconnect();
  });
});
