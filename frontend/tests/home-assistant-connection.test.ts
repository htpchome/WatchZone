import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFrigateWebRtcConnection } from "../src/providers/frigate/live/webrtc";
import { createHomeAssistantWebRtcConnection } from "../src/providers/home-assistant/live/webrtc";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { LiveStartupTiming } from "../src/core/live-startup-timing";

class FakeTrack extends EventTarget {
  public readonly kind = "video";
  public readyState: MediaStreamTrackState = "live";
  public readonly stop = vi.fn();

  public constructor(public readonly id = "video-track") {
    super();
  }

  public end(): void {
    this.readyState = "ended";
    this.dispatchEvent(new Event("ended"));
  }
}

class FakeMediaStream {
  private readonly _tracks: FakeTrack[] = [];

  public addTrack(track: FakeTrack): void {
    this._tracks.push(track);
  }

  public getTracks(): FakeTrack[] {
    return this._tracks;
  }
}

const EARLY_CANDIDATE = "candidate:early 1 udp 1 192.0.2.1 1234 typ host";
const BUFFERED_CANDIDATE = "candidate:buffered 1 udp 1 192.0.2.3 1234 typ host";
const LIVE_OFFER_LINES = [
  "v=0",
  "a=group:BUNDLE audio video",
  "m=audio 9 UDP/TLS/RTP/SAVPF 111",
  "a=mid:audio",
  "m=video 9 UDP/TLS/RTP/SAVPF 96",
  "a=mid:video",
];
const BROWSER_LIVE_OFFER = [
  ...LIVE_OFFER_LINES.slice(0, 4),
  `a=${EARLY_CANDIDATE}`,
  ...LIVE_OFFER_LINES.slice(4),
  "",
].join("\r\n");

class FakePeerConnection {
  public static instance?: FakePeerConnection;

  public connectionState: RTCPeerConnectionState = "new";
  public onconnectionstatechange: (() => void) | null = null;
  public onicecandidate: ((event: RTCPeerConnectionIceEvent) => void) | null =
    null;
  public ontrack: ((event: RTCTrackEvent) => void) | null = null;
  public localDescription: RTCSessionDescriptionInit | null = null;
  public remoteDescription: RTCSessionDescription | null = null;
  public readonly addIceCandidate = vi.fn(async () => undefined);
  public readonly addTransceiver = vi.fn();
  public readonly close = vi.fn();
  public readonly createDataChannel = vi.fn();
  public readonly createOffer = vi.fn(async () => ({
    type: "offer" as RTCSdpType,
    sdp: [...LIVE_OFFER_LINES, ""].join("\r\n"),
  }));
  public readonly setLocalDescription = vi.fn(async () => {
    this.localDescription = { type: "offer", sdp: BROWSER_LIVE_OFFER };
    for (const candidate of [EARLY_CANDIDATE, BUFFERED_CANDIDATE]) {
      this.onicecandidate?.({
        candidate: {
          candidate,
          toJSON: () => ({ candidate, sdpMid: "audio", sdpMLineIndex: 0 }),
        },
      } as unknown as RTCPeerConnectionIceEvent);
    }
  });
  public readonly setRemoteDescription = vi.fn(async (description) => {
    this.remoteDescription = description as RTCSessionDescription;
  });

  public constructor(public readonly configuration: RTCConfiguration) {
    FakePeerConnection.instance = this;
  }
}

describe("WebRTC connections", () => {
  const originalMediaStream = globalThis.MediaStream;
  const originalPeerConnection = globalThis.RTCPeerConnection;

  beforeEach(() => {
    FakePeerConnection.instance = undefined;
    globalThis.MediaStream = FakeMediaStream as unknown as typeof MediaStream;
    globalThis.RTCPeerConnection =
      FakePeerConnection as unknown as typeof RTCPeerConnection;
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    globalThis.MediaStream = originalMediaStream;
    globalThis.RTCPeerConnection = originalPeerConnection;
  });

  const fallbackStun = {
    urls: [
      "stun:stun.home-assistant.io:3478",
      "stun:stun.home-assistant.io:80",
    ],
  };
  const turn = {
    urls: "turn:relay.example.net:3478",
    username: "browser",
    credential: "test-credential",
  };
  const stunAndTurn = [{ urls: ["stun:stun.example.net:3478", turn.urls] }];

  it.each([
    ["adds STUN for an empty ICE list", { iceServers: [] }, [fallbackStun]],
    ["adds STUN when ICE servers are omitted", {}, [fallbackStun]],
    [
      "keeps TURN credentials when adding STUN",
      { iceServers: [turn] },
      [turn, fallbackStun],
    ],
    ["keeps configured STUN", { iceServers: stunAndTurn }, stunAndTurn],
    [
      "keeps a relay-only policy",
      { iceServers: [turn], iceTransportPolicy: "relay" },
      [turn],
    ],
  ] as const)(
    "Frigate WebRTC %s",
    async (_label, configuration, expectedServers) => {
      const api: HomeAssistantApi = {
        identity: {} as HomeAssistantApi["identity"],
        callWS: vi.fn(async () => ({
          configuration,
        })) as HomeAssistantApi["callWS"],
        resolveUrl: (path) => path,
        subscribeMessage: vi.fn(async () => vi.fn()),
      };
      const abort = new AbortController();
      const connecting = createFrigateWebRtcConnection(
        api,
        "camera.front",
        abort.signal,
        vi.fn(),
        new LiveStartupTiming("frigate:camera.front"),
      );
      const cancelled = expect(connecting).rejects.toMatchObject({
        name: "AbortError",
      });
      try {
        await vi.waitFor(() =>
          expect(FakePeerConnection.instance?.configuration).toEqual({
            ...configuration,
            iceServers: expectedServers,
          }),
        );
      } finally {
        abort.abort();
        await cancelled;
      }
    },
  );

  it("bounds a client-configuration request stalled by an HA reboot", async () => {
    vi.useFakeTimers();
    const callWS = vi.fn(() => new Promise(() => undefined));
    const api: HomeAssistantApi = {
      identity: {} as HomeAssistantApi["identity"],
      callWS: callWS as HomeAssistantApi["callWS"],
      resolveUrl: (path) => path,
      subscribeMessage: vi.fn(),
    };
    const connecting = createHomeAssistantWebRtcConnection(
      api,
      "camera.front",
      new AbortController().signal,
      vi.fn(),
      new LiveStartupTiming("home_assistant:camera.front"),
    );
    const rejection = expect(connecting).rejects.toThrow(
      "Timed out requesting Home Assistant WebRTC configuration",
    );

    await vi.advanceTimersByTimeAsync(15_000);
    await rejection;
    expect(FakePeerConnection.instance).toBeUndefined();
  });

  it("negotiates immediately and buffers candidates until they are usable", async () => {
    let offerCallback: ((event: unknown) => void) | undefined;
    const unsubscribe = vi.fn();
    const callWS = vi.fn(async (message: { type: string }) => {
      if (message.type === "camera/webrtc/get_client_config") {
        return { configuration: { iceServers: [] }, dataChannel: "camera" };
      }
      return undefined;
    });
    const api: HomeAssistantApi = {
      identity: {} as HomeAssistantApi["identity"],
      callWS: callWS as HomeAssistantApi["callWS"],
      resolveUrl: (path) => path,
      subscribeMessage: vi.fn(async (callback, message: { type: string }) => {
        if (message.type === "camera_optics/live/webrtc/offer")
          offerCallback = callback as (event: unknown) => void;
        return unsubscribe;
      }),
    };
    const onFailure = vi.fn();
    const timing = new LiveStartupTiming("home_assistant:camera.front");

    const connecting = createHomeAssistantWebRtcConnection(
      api,
      "camera.front",
      new AbortController().signal,
      onFailure,
      timing,
    );
    await vi.waitFor(() => expect(offerCallback).toBeTypeOf("function"));
    const peer = FakePeerConnection.instance;
    expect(peer).toBeDefined();
    if (!peer || !offerCallback) {
      return;
    }

    peer.onicecandidate?.({
      candidate: {
        candidate: "candidate:late 1 udp 1 192.0.2.2 1234 typ host",
        toJSON: () => ({
          candidate: "candidate:late 1 udp 1 192.0.2.2 1234 typ host",
        }),
      },
    } as unknown as RTCPeerConnectionIceEvent);
    offerCallback({
      type: "candidate",
      candidate: { candidate: "remote-candidate" },
    });
    offerCallback({
      type: "session",
      session_id: "session-1",
      signaling_path: "frigate:trickle_ice",
      signaling_fallback_reason: null,
    });
    offerCallback({ type: "answer", answer: "camera_optics-answer" });
    await vi.waitFor(() =>
      expect(peer.setRemoteDescription).toHaveBeenCalled(),
    );
    const track = new FakeTrack();
    peer.ontrack?.({ track } as unknown as RTCTrackEvent);
    const connection = await connecting;

    expect(peer.configuration).toEqual({ iceServers: [fallbackStun] });
    expect(peer.createDataChannel).toHaveBeenCalledWith("camera");
    expect(peer.addTransceiver).toHaveBeenCalledWith("audio", {
      direction: "recvonly",
    });
    expect(peer.addTransceiver).toHaveBeenCalledWith("video", {
      direction: "recvonly",
    });
    expect(api.subscribeMessage).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        type: "camera_optics/live/webrtc/offer",
        entity_id: "camera.front",
        offer: BROWSER_LIVE_OFFER,
      }),
    );
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/live/webrtc/candidate",
      entity_id: "camera.front",
      session_id: "session-1",
      candidate: {
        candidate: "candidate:late 1 udp 1 192.0.2.2 1234 typ host",
      },
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "camera_optics/live/webrtc/candidate",
      entity_id: "camera.front",
      session_id: "session-1",
      candidate: {
        candidate: BUFFERED_CANDIDATE,
        sdpMid: "audio",
        sdpMLineIndex: 0,
      },
    });
    expect(callWS).not.toHaveBeenCalledWith(
      expect.objectContaining({
        type: "camera_optics/live/webrtc/candidate",
        candidate: expect.objectContaining({
          candidate: expect.stringContaining("candidate:early"),
        }),
      }),
    );
    expect(peer.addIceCandidate).toHaveBeenCalledWith({
      candidate: "remote-candidate",
    });
    expect(connection.stream?.getTracks()).toHaveLength(1);
    expect(connection.video?.srcObject).toBe(connection.stream);
    expect(connection.video?.muted).toBe(true);
    expect(connection.video?.defaultMuted).toBe(true);
    expect(timing.snapshot().phases).toMatchObject({
      answer_received: expect.any(Number),
      client_config_received: expect.any(Number),
      first_local_candidate: expect.any(Number),
      first_remote_candidate: expect.any(Number),
      local_description_set: expect.any(Number),
      offer_created: expect.any(Number),
      peer_created: expect.any(Number),
      remote_description_set: expect.any(Number),
      session_received: expect.any(Number),
      signaling_started: expect.any(Number),
      video_track_received: expect.any(Number),
    });
    expect(timing.snapshot().signalingPath).toBe("frigate:trickle_ice");
    expect(timing.snapshot().signalingFallbackReason).toBeUndefined();
    expect(onFailure).not.toHaveBeenCalled();

    connection.park?.();
    expect(connection.video?.srcObject).toBeNull();
    expect(peer.close).not.toHaveBeenCalled();
    connection.resume?.();
    expect(connection.video?.srcObject).toBe(connection.stream);

    vi.useFakeTimers();
    peer.connectionState = "disconnected";
    peer.onconnectionstatechange?.();
    expect(onFailure).not.toHaveBeenCalled();
    peer.connectionState = "connected";
    peer.onconnectionstatechange?.();
    await vi.runAllTimersAsync();
    expect(onFailure).not.toHaveBeenCalled();

    peer.connectionState = "disconnected";
    peer.onconnectionstatechange?.();
    await vi.runOnlyPendingTimersAsync();
    expect(onFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "peer_failed",
        message: "WebRTC connection remained disconnected",
      }),
    );
    onFailure.mockClear();
    vi.useFakeTimers();

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    peer.connectionState = "disconnected";
    peer.onconnectionstatechange?.();
    await vi.advanceTimersByTimeAsync(5_050);
    expect(onFailure).not.toHaveBeenCalled();
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    peer.connectionState = "connected";
    peer.onconnectionstatechange?.();

    offerCallback({ type: "error", message: "camera connection lost" });
    await vi.waitFor(() =>
      expect(onFailure).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "signaling_failed",
          message: "camera connection lost",
        }),
      ),
    );

    onFailure.mockClear();
    const replacementTrack = new FakeTrack("replacement-video-track");
    peer.ontrack?.({ track: replacementTrack } as unknown as RTCTrackEvent);
    track.end();
    expect(onFailure).not.toHaveBeenCalled();
    replacementTrack.end();
    expect(onFailure).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "track_ended",
        message: "WebRTC video track ended",
      }),
    );

    connection.close();
    expect(connection.video?.srcObject).toBeNull();
    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(peer.close).toHaveBeenCalledOnce();
  });

  it("rejects a peer failure before the first track without waiting for timeout", async () => {
    let offerCallback: ((event: unknown) => void) | undefined;
    const callWS = vi.fn(async () => ({
      configuration: { iceServers: [] },
    }));
    const api: HomeAssistantApi = {
      identity: {} as HomeAssistantApi["identity"],
      callWS: callWS as HomeAssistantApi["callWS"],
      resolveUrl: (path) => path,
      subscribeMessage: vi.fn(async (callback, message: { type: string }) => {
        if (message.type === "camera_optics/live/webrtc/offer")
          offerCallback = callback as (event: unknown) => void;
        return vi.fn();
      }),
    };
    const connecting = createHomeAssistantWebRtcConnection(
      api,
      "camera.front",
      new AbortController().signal,
      vi.fn(),
      new LiveStartupTiming("home_assistant:camera.front"),
    );
    await vi.waitFor(() => expect(offerCallback).toBeTypeOf("function"));
    const peer = FakePeerConnection.instance;
    expect(peer).toBeDefined();
    if (!peer) return;

    peer.connectionState = "failed";
    peer.onconnectionstatechange?.();

    await expect(connecting).rejects.toMatchObject({
      code: "peer_failed",
      message: "WebRTC connection failed",
    });
    expect(peer.close).toHaveBeenCalledOnce();
  });
});
