import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ClientDiagnostics,
  recordDiagnostic,
  type DiagnosticEvent,
} from "../src/core/diagnostics";
import {
  MediaSessionManager,
  type MediaConnection,
} from "../src/core/media-session-manager";
import { RecordedMediaPlaybackController } from "../src/features/media-viewer/recorded-media-playback.controller";
import type { HomeAssistantApi } from "../src/core/home-assistant";

import { WebRtcAttemptDiagnostics } from "../src/core/webrtc-attempt-diagnostics";

const GENERATION = "a".repeat(32);
const NEXT_GENERATION = "b".repeat(32);
const clients: ClientDiagnostics[] = [];

function fixture() {
  let policy:
    ((value: { enabled: boolean; generation: string }) => void) | undefined;
  const listeners = new Map<string, () => void>();
  const unsubscribe = vi.fn();
  const callWS = vi.fn().mockResolvedValue({ accepted: 1 });
  const subscribeMessage = vi.fn(
    async (listener: typeof policy, message: unknown) => {
      void message;
      policy = listener;
      return unsubscribe;
    },
  );
  const identity = {
    addEventListener: vi.fn((name: string, listener: () => void) =>
      listeners.set(name, listener),
    ),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
  };
  const api = {
    identity,
    callWS,
    subscribeMessage,
  } as unknown as HomeAssistantApi;
  const client = new ClientDiagnostics(api);
  clients.push(client);
  return {
    api,
    client,
    callWS,
    subscribeMessage,
    unsubscribe,
    listeners,
    policy: (enabled: boolean, generation = GENERATION) =>
      policy?.({ enabled, generation }),
    publish: (value: unknown) =>
      policy?.(value as { enabled: boolean; generation: string }),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const client of clients.splice(0)) client.dispose();
  window.dispatchEvent(new Event("pagehide"));
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("optional browser diagnostics", () => {
  it("subscribes only to capture policy and uploads nothing until explicitly enabled", async () => {
    const { client, callWS, subscribeMessage, policy } = fixture();
    expect(subscribeMessage.mock.calls[0]?.[1]).toEqual({
      type: "camera_optics/diagnostics/subscribe",
    });
    for (let i = 0; i < 1000; i++) client.record({ event: "live_playing" });
    await vi.advanceTimersByTimeAsync(2000);
    expect(callWS).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    policy(false);
    client.record({ event: "live_failed" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(callWS).not.toHaveBeenCalled();
  });

  it("fails closed when capture policy is malformed", async () => {
    const { client, callWS, policy, publish } = fixture();
    expect(() => publish(null)).not.toThrow();
    publish({ enabled: "true", generation: GENERATION });
    client.record({ event: "live_failed" });
    policy(true, "invalid-generation");
    client.record({ event: "live_playing" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(callWS).not.toHaveBeenCalled();
  });

  it("batches only primitive allowlisted context and copies values before upload", async () => {
    const { client, callWS, policy } = fixture();
    policy(true);
    const event = {
      event: "recorded_ready",
      media: "export",
      elapsed_ms: 742.4,
      entity_id: "camera.hall",
      transport: "file",
      url: "https://private.example/video?token=secret",
      message: "password=secret",
      stack: "private stack",
    } as DiagnosticEvent & { url: string; message: string; stack: string };
    client.record(event);
    (event as { entity_id: string }).entity_id = "camera.changed";
    await vi.advanceTimersByTimeAsync(499);
    expect(callWS).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(callWS).toHaveBeenCalledTimes(1);
    const batch = callWS.mock.calls[0]![0];
    expect(batch.capture_generation).toBe(GENERATION);
    expect(batch.client_id).toMatch(/^[a-f0-9]{8}$/u);
    expect(batch.events).toContainEqual({
      event: "recorded_ready",
      media: "export",
      elapsed_ms: 742,
      entity_id: "camera.hall",
      transport: "file",
    });
    expect(JSON.stringify(batch)).not.toMatch(
      /secret|private|stack|camera.changed/u,
    );
  });

  it("uploads one WebRTC summary with no raw candidate or SDP data", async () => {
    const { client, policy, callWS } = fixture();
    policy(true);
    const trace = new WebRtcAttemptDiagnostics((webrtc, elapsed_ms, reason) =>
      client.record({
        event: "talk_webrtc_attempt",
        webrtc,
        elapsed_ms,
        reason,
      }),
    );
    trace.session("home_assistant:shared_input");
    trace.answer(
      "a=ice-pwd:secret\r\na=candidate:1 1 TCP 1 172.16.3.3 18555 typ host tcptype passive\r\n",
    );
    trace.description();
    trace.candidate("candidate:2 1 udp 1 100.64.1.2 30000 typ host");
    trace.candidate("candidate:2 1 udp 1 100.64.1.2 30000 typ host");
    const peer = {
      iceConnectionState: "checking",
      connectionState: "connecting",
    } as const;
    trace.finish(peer, "connection_timeout");
    trace.finish(peer);
    await vi.advanceTimersByTimeAsync(500);

    expect(callWS.mock.calls[0]?.[0].events).toEqual([
      { event: "capture_started" },
      {
        event: "talk_webrtc_attempt",
        reason: "connection_timeout",
        elapsed_ms: expect.any(Number),
        webrtc: {
          path: "home_assistant:shared_input",
          phase: "description",
          candidate_types: ["host"],
          candidate_protocols: ["tcp", "udp"],
          candidate_addresses: ["private_172", "shared_ipv4"],
          ice_state: "checking",
          peer_state: "connecting",
        },
      },
    ]);
  });

  it("bounds queued events to forty and batches to twenty", async () => {
    const { client, callWS, policy } = fixture();
    policy(true);
    for (let i = 0; i < 100; i++)
      client.record({ event: "recorded_seeked", elapsed_ms: i });
    await vi.advanceTimersByTimeAsync(1500);
    expect(callWS).toHaveBeenCalledTimes(2);
    const batches = callWS.mock.calls.map(
      ([batch]) => batch.events as DiagnosticEvent[],
    );
    expect(batches.every((batch) => batch.length <= 20)).toBe(true);
    expect(batches.flat()).toHaveLength(40);
    expect(batches.flat()[0]?.elapsed_ms).toBe(60);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("serializes uploads and does not retry failed batches", async () => {
    const { client, callWS, policy } = fixture();
    let reject!: (reason: unknown) => void;
    callWS.mockImplementationOnce(
      () =>
        new Promise((_resolve, failed) => {
          reject = failed;
        }),
    );
    policy(true);
    await vi.advanceTimersByTimeAsync(500);
    client.record({ event: "recorded_buffering" });
    await vi.advanceTimersByTimeAsync(4000);
    expect(callWS).toHaveBeenCalledTimes(1);
    reject(new Error("Transport unavailable"));
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(500);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS.mock.calls[1]![0].events).toEqual([
      { event: "recorded_buffering" },
    ]);
  });

  it("drops pending events when capture is disabled or its generation changes", async () => {
    const { client, callWS, policy } = fixture();
    policy(true);
    client.record({ event: "live_failed" });
    policy(false);
    policy(true, NEXT_GENERATION);
    client.record({ event: "live_playing" });
    await vi.advanceTimersByTimeAsync(500);
    const batch = callWS.mock.calls[0]![0];
    expect(batch.capture_generation).toBe(NEXT_GENERATION);
    expect(batch.events.map((event: DiagnosticEvent) => event.event)).toEqual([
      "capture_started",
      "live_playing",
    ]);
  });

  it("drops data on disconnect and releases subscription and connection listeners on disposal", async () => {
    const { client, callWS, policy, listeners, unsubscribe, api } = fixture();
    await Promise.resolve();
    policy(true);
    client.record({ event: "live_playing" });
    listeners.get("disconnected")?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(callWS).not.toHaveBeenCalled();
    client.dispose();
    client.dispose();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.identity.removeEventListener).toHaveBeenCalledWith(
      "disconnected",
      expect.any(Function),
    );
    expect(listeners.size).toBe(0);
  });

  it("unsubscribes when policy registration resolves after disposal", async () => {
    let complete!: (unsubscribe: () => void) => void;
    const unsubscribe = vi.fn();
    const api = {
      identity: {},
      subscribeMessage: () =>
        new Promise<() => void>((resolve) => {
          complete = resolve;
        }),
      callWS: vi.fn(),
    } as unknown as HomeAssistantApi;
    const client = new ClientDiagnostics(api);
    clients.push(client);
    client.dispose();
    complete(unsubscribe);
    await Promise.resolve();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("reuses one document client for the same HA connection and cleans it on pagehide", async () => {
    const { api, client, subscribeMessage, unsubscribe } = fixture();
    await Promise.resolve();
    client.dispose();
    subscribeMessage.mockClear();
    unsubscribe.mockClear();
    recordDiagnostic(api, { event: "live_connecting" });
    recordDiagnostic({ ...api }, { event: "live_playing" });
    expect(subscribeMessage).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    window.dispatchEvent(new Event("pagehide"));
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

function enabledPlaybackApi() {
  const callWS = vi.fn(async (message: Readonly<Record<string, unknown>>) =>
    message.type === "auth/sign_path"
      ? { path: message.path }
      : { accepted: 1 },
  );
  const api = {
    identity: {},
    callWS,
    resolveUrl: (path: string) => new URL(path, "https://ha.example").href,
    subscribeMessage: async (
      callback: (policy: { enabled: boolean; generation: string }) => void,
    ) => {
      callback({ enabled: true, generation: GENERATION });
      return () => undefined;
    },
  } as unknown as HomeAssistantApi;
  const uploaded = () =>
    callWS.mock.calls
      .filter(
        ([message]) => message.type === "camera_optics/diagnostics/record",
      )
      .flatMap(([message]) => message.events as DiagnosticEvent[]);
  return { api, uploaded };
}

describe("playback diagnostic instrumentation", () => {
  it("reports actual live connection and usable-presentation milestones without changing leases", async () => {
    const { api, uploaded } = enabledPlaybackApi();
    const manager = new MediaSessionManager({ clientDeviceClass: "desktop" });
    let connect!: (connection: MediaConnection) => void;
    const close = vi.fn();
    const factory = vi.fn(
      () =>
        new Promise<MediaConnection>((resolve) => {
          connect = resolve;
        }),
    );
    const key = "private-transport-key?authSig=must-not-upload";
    const lease = manager.acquire({
      api,
      entityId: "camera.hall",
      cameraKey: "camera.hall",
      key,
      retention: "preferred",
      factory,
    });
    try {
      expect(lease.getSnapshot().state).toBe("connecting");
      await vi.advanceTimersByTimeAsync(37);
      const video = document.createElement("video");
      vi.spyOn(video, "play").mockResolvedValue(undefined);
      vi.spyOn(video, "pause").mockImplementation(() => undefined);
      vi.spyOn(video, "load").mockImplementation(() => undefined);
      connect({ transport: "webrtc", video, close });
      await Promise.resolve();
      expect(lease.getSnapshot().state).toBe("live");
      expect(lease.getSnapshot().usable).not.toBe(true);
      await vi.advanceTimersByTimeAsync(13);
      lease.markUsable();
      expect(lease.getSnapshot().usable).toBe(true);
      const retainedLease = manager.acquireUsable(key, api);
      expect(retainedLease?.getSnapshot().usable).toBe(true);
      expect(retainedLease?.getSnapshot().video).toBe(video);
      expect(factory).toHaveBeenCalledTimes(1);
      retainedLease?.release();
      expect(lease.getSnapshot().state).toBe("live");
      await vi.advanceTimersByTimeAsync(500);
      const milestones = uploaded().filter(
        ({ event }) => event === "live_connected" || event === "live_playing",
      );
      expect(milestones.map(({ event }) => event)).toEqual([
        "live_connected",
        "live_playing",
      ]);
      for (const milestone of milestones) {
        expect(milestone.entity_id).toBe("camera.hall");
        expect(milestone.transport).toBe("webrtc");
        expect(Number.isInteger(milestone.elapsed_ms)).toBe(true);
        expect(milestone.elapsed_ms).toBeGreaterThanOrEqual(0);
      }
      expect(JSON.stringify(uploaded())).not.toContain("must-not-upload");
      expect(close).not.toHaveBeenCalled();
      lease.release();
    } finally {
      manager.closeAll();
    }
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("reports recorded source failure and successful fallback through the real load path", async () => {
    const { api, uploaded } = enabledPlaybackApi();
    const ready = vi.fn();
    const failed = vi.fn();
    const controller = new RecordedMediaPlaybackController(
      () => api,
      failed,
      ready,
    );
    const video = document.createElement("video");
    Object.defineProperty(video, "readyState", {
      configurable: true,
      value: HTMLMediaElement.HAVE_CURRENT_DATA,
    });
    vi.spyOn(video, "load").mockImplementation(() => undefined);
    vi.spyOn(video, "pause").mockImplementation(() => undefined);
    const play = vi
      .spyOn(video, "play")
      .mockRejectedValueOnce(new Error("private token=must-not-upload"))
      .mockResolvedValue(undefined);
    try {
      await controller.load(video, {
        id: "private-review-id",
        title: "Private footage title",
        kind: "video",
        presentation: "export",
        preferredTransport: "file",
        history: {
          entityId: "camera.hall",
          cameraLabel: "Hall",
          selectedDate: "2026-12-06",
          view: "events",
        },
        sources: [
          {
            transport: "file",
            content_type: "video/mp4",
            url: "/first.mp4?authSig=must-not-upload",
          },
          {
            transport: "file",
            content_type: "video/mp4",
            url: "/fallback.mp4?authSig=must-not-upload",
          },
        ],
      });
      expect(play).toHaveBeenCalledTimes(2);
      expect(ready).toHaveBeenCalledTimes(1);
      expect(failed).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(500);
      const milestones = uploaded().filter(({ event }) =>
        event.startsWith("recorded_"),
      );
      expect(milestones.map(({ event }) => event)).toEqual([
        "recorded_loading",
        "recorded_source_failed",
        "recorded_ready",
      ]);
      expect(
        milestones.every(
          ({ entity_id, media }) =>
            entity_id === "camera.hall" && media === "export",
        ),
      ).toBe(true);
      expect(milestones[1]).toMatchObject({
        transport: "file",
        reason: "transport_failed",
      });
      expect(milestones[2]).toMatchObject({
        transport: "file",
        elapsed_ms: expect.any(Number),
      });
      expect(JSON.stringify(uploaded())).not.toMatch(
        /must-not-upload|private-review-id|Private footage title/u,
      );
    } finally {
      controller.stop(video);
    }
  });
});
