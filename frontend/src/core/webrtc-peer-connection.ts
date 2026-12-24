import {
  WebRtcAttemptDiagnostics,
  type ReportWebRtcAttempt,
} from "./webrtc-attempt-diagnostics";
import type { LiveStartupTiming } from "./live-startup-timing";
import { resumeMediaElement, setMediaElementMuted } from "./media-playback";
import {
  MediaConnectionError,
  mediaConnectionErrorCode,
  normalizeMediaConnectionError,
} from "./media-connection-error";
import type { MediaConnection } from "./media-session-manager";

export type WebRtcSignalingEvent =
  | {
      readonly type: "session";
      readonly sessionId: string;
      readonly path: string;
      readonly fallbackReason?: string | null;
    }
  | { readonly type: "answer"; readonly answer: string }
  | { readonly type: "candidate"; readonly candidate: RTCIceCandidateInit }
  | { readonly type: "error"; readonly message: string };

export interface WebRtcSignalingAdapter {
  sendCandidate(
    sessionId: string,
    candidate: RTCIceCandidateInit,
  ): Promise<void>;
  subscribe(
    offer: string,
    callback: (event: WebRtcSignalingEvent) => void,
  ): Promise<() => void>;
}

export interface WebRtcPeerConnectionOptions {
  readonly configuration: RTCConfiguration;
  readonly connectTimeoutMs: number;
  readonly dataChannel?: string;
  readonly disconnectedGraceMs: number;
  readonly onFailure: (error: Error) => void;
  readonly signal: AbortSignal;
  readonly signaling: WebRtcSignalingAdapter;
  readonly reportAttempt?: ReportWebRtcAttempt;
  readonly timing: LiveStartupTiming;
}

export interface WebRtcTalkPeerConnection {
  readonly signalingPath?: string;
  close(): void;
}

export interface WebRtcTalkPeerConnectionOptions {
  readonly configuration: RTCConfiguration;
  readonly connectTimeoutMs: number;
  readonly localStream: MediaStream;
  readonly signal: AbortSignal;
  readonly signaling: WebRtcSignalingAdapter;
  readonly reportAttempt?: ReportWebRtcAttempt;
  onFailure(error: Error): void;
  onSignalingPath(path: string): void;
}

/** Own a retained WebRTC video without retaining decoder presentation work. */
export function attachWebRtcVideo(
  connection: MediaConnection,
  initialMuted: boolean,
  onVideo?: (video: HTMLVideoElement) => void,
): MediaConnection {
  let muted = initialMuted;
  const createVideo = (): HTMLVideoElement => {
    const element = document.createElement("video");
    element.autoplay = true;
    element.playsInline = true;
    setMediaElementMuted(element, muted);
    element.srcObject = connection.stream ?? null;
    return element;
  };
  const disposeVideo = (element: HTMLVideoElement): void => {
    element.pause();
    element.srcObject = null;
    element.load();
    element.remove();
  };
  let video = createVideo();
  let parked = false;

  return {
    ...connection,
    get video() {
      return video;
    },
    park: () => {
      if (parked) return;
      parked = true;
      muted = video.muted;
      // Dispose the complete element pipeline while retaining the peer and
      // stream. Older Android WebViews may keep a hardware decoder allocated
      // when a parked element is merely reset and later reused.
      disposeVideo(video);
    },
    resume: () => {
      if (!parked) return resumeMediaElement(video);
      video = createVideo();
      parked = false;
      onVideo?.(video);
      return resumeMediaElement(video);
    },
    close: () => {
      if (!parked) disposeVideo(video);
      parked = true;
      connection.close();
    },
  };
}

function abortError(): DOMException {
  return new DOMException("Connection cancelled", "AbortError");
}

/** Keep the browser's candidate placement and trickle anything it has not serialized. */
function signalingOffer(
  peer: RTCPeerConnection,
  offer: RTCSessionDescriptionInit,
  pendingCandidates: RTCIceCandidateInit[],
): string {
  const sdp = peer.localDescription?.sdp ?? offer.sdp ?? "";
  if (pendingCandidates.length) {
    const media = sdp
      .split(/^m=/mu)
      .slice(1)
      .map((section) => new Set(section.split(/\r?\n/u)));
    for (let index = pendingCandidates.length - 1; index >= 0; index--) {
      const candidate = pendingCandidates[index]!;
      const section =
        candidate.sdpMid == null
          ? media[candidate.sdpMLineIndex ?? -1]
          : media.find((lines) => lines.has(`a=mid:${candidate.sdpMid}`));
      if (section?.has(`a=${candidate.candidate}`))
        pendingCandidates.splice(index, 1);
    }
  }
  return sdp;
}

/** Return whether a remote SDP answer accepts browser-to-camera audio. */
export function answerAcceptsOutgoingAudio(answer: string): boolean {
  const normalized = answer.replaceAll("\r", "");
  const sections = normalized.split("\nm=");
  const sessionDirection = sections[0]
    ?.split("\n")
    .find((line) => /^a=(sendrecv|sendonly|recvonly|inactive)$/.test(line))
    ?.slice(2);
  for (const section of sections.slice(1)) {
    const lines = section.split("\n");
    const media = lines[0]?.trim().split(/\s+/);
    if (media?.[0] !== "audio" || media[1] === "0") continue;
    const mediaDirection = lines
      .find((line) => /^a=(sendrecv|sendonly|recvonly|inactive)$/.test(line))
      ?.slice(2);
    const direction = mediaDirection ?? sessionDirection ?? "sendrecv";
    return direction === "recvonly" || direction === "sendrecv";
  }
  return false;
}

export async function createWebRtcPeerConnection(
  options: WebRtcPeerConnectionOptions,
): Promise<MediaConnection> {
  const {
    configuration,
    connectTimeoutMs,
    dataChannel,
    disconnectedGraceMs,
    onFailure,
    signal,
    signaling,
    reportAttempt,
    timing,
  } = options;
  if (typeof RTCPeerConnection === "undefined") {
    throw new MediaConnectionError(
      "unsupported",
      "This browser does not support WebRTC",
    );
  }
  if (signal.aborted) throw abortError();

  const peer = new RTCPeerConnection(configuration);
  const trace = reportAttempt && new WebRtcAttemptDiagnostics(reportAttempt);
  timing.mark("peer_created");
  const stream = new MediaStream();
  let closed = false;
  let connected = false;
  let sessionId: string | undefined;
  let unsubscribe: (() => void) | undefined;
  let rejectPending: ((error: unknown) => void) | undefined;
  let disconnectedTimer: ReturnType<typeof setTimeout> | undefined;
  const localCandidates: RTCIceCandidateInit[] = [];
  const remoteCandidates: RTCIceCandidateInit[] = [];

  const close = (): void => {
    if (closed) return;
    closed = true;
    signal.removeEventListener("abort", handleAbort);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    unsubscribe?.();
    unsubscribe = undefined;
    if (disconnectedTimer) clearTimeout(disconnectedTimer);
    disconnectedTimer = undefined;
    peer.onconnectionstatechange = null;
    peer.onicecandidate = null;
    peer.ontrack = null;
    trace?.finish(peer);
    peer.close();
    for (const track of stream.getTracks()) track.stop();
  };

  const fail = (error: unknown): void => {
    if (closed) return;
    const normalized = normalizeMediaConnectionError(
      error,
      "peer_failed",
      "WebRTC connection failed",
    );
    if (connected) onFailure(normalized);
    else rejectPending?.(normalized);
  };

  const handleAbort = (): void => {
    if (connected) close();
    else rejectPending?.(abortError());
  };
  signal.addEventListener("abort", handleAbort, { once: true });

  const sendCandidate = async (
    candidate: RTCIceCandidateInit,
  ): Promise<void> => {
    if (!sessionId || closed) {
      localCandidates.push(candidate);
      return;
    }
    await signaling.sendCandidate(sessionId, candidate);
  };

  peer.onicecandidate = (event) => {
    if (!event.candidate?.candidate) return;
    timing.mark("first_local_candidate");
    void sendCandidate(event.candidate.toJSON()).catch((error: unknown) =>
      fail(
        normalizeMediaConnectionError(
          error,
          "signaling_failed",
          "Unable to send a WebRTC candidate",
        ),
      ),
    );
  };
  const handleConnectionStateChange = (): void => {
    if (peer.connectionState === "connected") trace?.finish(peer);
    if (document.visibilityState !== "visible") {
      if (disconnectedTimer) clearTimeout(disconnectedTimer);
      disconnectedTimer = undefined;
      return;
    }
    if (peer.connectionState === "failed") {
      if (disconnectedTimer) clearTimeout(disconnectedTimer);
      disconnectedTimer = undefined;
      fail(new MediaConnectionError("peer_failed", "WebRTC connection failed"));
    } else if (peer.connectionState === "disconnected") {
      disconnectedTimer ??= setTimeout(() => {
        disconnectedTimer = undefined;
        if (peer.connectionState === "disconnected") {
          fail(
            new MediaConnectionError(
              "peer_failed",
              "WebRTC connection remained disconnected",
            ),
          );
        }
      }, disconnectedGraceMs);
    } else if (disconnectedTimer) {
      clearTimeout(disconnectedTimer);
      disconnectedTimer = undefined;
    }
  };
  const handleVisibilityChange = (): void => {
    if (document.visibilityState === "visible") handleConnectionStateChange();
  };
  document.addEventListener("visibilitychange", handleVisibilityChange);
  peer.onconnectionstatechange = handleConnectionStateChange;

  const ready = new Promise<MediaConnection>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      rejectPending?.(
        new MediaConnectionError(
          "connection_timeout",
          "Timed out connecting to the WebRTC stream",
        ),
      );
    }, connectTimeoutMs);

    rejectPending = (error: unknown) => {
      if (connected || closed) return;
      window.clearTimeout(timeout);
      const normalized = normalizeMediaConnectionError(
        error,
        "peer_failed",
        "WebRTC connection failed",
      );
      trace?.finish(peer, mediaConnectionErrorCode(normalized));
      close();
      reject(normalized);
    };

    const handleSignalingEvent = async (
      event: WebRtcSignalingEvent,
    ): Promise<void> => {
      if (closed) return;
      try {
        if (event.type === "session") {
          timing.mark("session_received");
          timing.setSignaling(event.path, event.fallbackReason);
          trace?.session(event.path);
          sessionId = event.sessionId;
          await Promise.all(localCandidates.splice(0).map(sendCandidate));
        } else if (event.type === "answer") {
          trace?.answer(event.answer);
          timing.mark("answer_received");
          await peer.setRemoteDescription({
            type: "answer",
            sdp: event.answer,
          });
          trace?.description();
          timing.mark("remote_description_set");
          await Promise.all(
            remoteCandidates
              .splice(0)
              .map((candidate) => peer.addIceCandidate(candidate)),
          );
        } else if (event.type === "candidate") {
          trace?.candidate(event.candidate.candidate);
          timing.mark("first_remote_candidate");
          if (peer.remoteDescription)
            await peer.addIceCandidate(event.candidate);
          else remoteCandidates.push(event.candidate);
        } else {
          fail(
            new MediaConnectionError(
              "signaling_failed",
              event.message || "WebRTC signaling failed",
            ),
          );
        }
      } catch (error) {
        fail(
          normalizeMediaConnectionError(
            error,
            "signaling_failed",
            "WebRTC signaling failed",
          ),
        );
      }
    };

    peer.ontrack = (event) => {
      const track = event.track;
      if (!stream.getTracks().some((current) => current.id === track.id)) {
        stream.addTrack(track);
      }
      if (track.kind === "video") {
        track.addEventListener(
          "ended",
          () => {
            const hasLiveReplacement = stream
              .getTracks()
              .some(
                (current) =>
                  current !== track &&
                  current.kind === "video" &&
                  current.readyState !== "ended",
              );
            if (!closed && !hasLiveReplacement) {
              fail(
                new MediaConnectionError(
                  "track_ended",
                  "WebRTC video track ended",
                ),
              );
            }
          },
          { once: true },
        );
      }
      if (!connected && track.kind === "video") {
        timing.mark("video_track_received");
        connected = true;
        window.clearTimeout(timeout);
        resolve({ stream, timing, transport: "webrtc", close });
      }
    };

    void (async () => {
      try {
        if (dataChannel) peer.createDataChannel(dataChannel);
        peer.addTransceiver("audio", { direction: "recvonly" });
        peer.addTransceiver("video", { direction: "recvonly" });
        const offer = await peer.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        timing.mark("offer_created");
        await peer.setLocalDescription(offer);
        timing.mark("local_description_set");
        if (closed || signal.aborted) {
          rejectPending?.(abortError());
          return;
        }
        const localOffer = signalingOffer(peer, offer, localCandidates);
        timing.mark("signaling_started");
        unsubscribe = await signaling.subscribe(localOffer, (event) => {
          void handleSignalingEvent(event);
        });
        if (closed) {
          unsubscribe();
          unsubscribe = undefined;
        }
      } catch (error) {
        fail(
          normalizeMediaConnectionError(
            error,
            "signaling_failed",
            "Unable to start WebRTC signaling",
          ),
        );
      }
    })();
  });

  return ready;
}

/** Creates an isolated send-only microphone peer without owning local tracks. */
export function createWebRtcTalkPeerConnection(
  options: WebRtcTalkPeerConnectionOptions,
): Promise<WebRtcTalkPeerConnection> {
  if (typeof RTCPeerConnection === "undefined") {
    return Promise.reject(
      new MediaConnectionError(
        "unsupported",
        "This browser does not support WebRTC",
      ),
    );
  }
  if (options.signal.aborted) return Promise.reject(abortError());

  const peer = new RTCPeerConnection(options.configuration);
  const trace =
    options.reportAttempt &&
    new WebRtcAttemptDiagnostics(options.reportAttempt);
  const localCandidates: RTCIceCandidateInit[] = [];
  const remoteCandidates: RTCIceCandidateInit[] = [];
  let closed = false;
  let sessionId: string | undefined;
  let signalingPath: string | undefined;
  let unsubscribe: (() => void) | undefined;
  let rejectPending: ((error: unknown) => void) | undefined;
  let microphone: RTCRtpTransceiver | undefined;

  const addRemoteCandidate = (candidate: RTCIceCandidateInit): Promise<void> =>
    peer.addIceCandidate(
      candidate.candidate &&
        candidate.sdpMid == null &&
        (candidate.sdpMLineIndex == null || candidate.sdpMLineIndex === 0)
        ? { ...candidate, sdpMid: microphone?.mid ?? "0" }
        : candidate,
    );

  const close = (): void => {
    if (closed) return;
    closed = true;
    options.signal.removeEventListener("abort", handleAbort);
    unsubscribe?.();
    unsubscribe = undefined;
    peer.onconnectionstatechange = null;
    peer.oniceconnectionstatechange = null;
    peer.onicecandidate = null;
    trace?.finish(peer);
    peer.close();
  };
  const handleAbort = (): void => rejectPending?.(abortError());
  options.signal.addEventListener("abort", handleAbort, { once: true });

  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      trace?.finish(peer, "connection_timeout");
      fail(new Error("Timed out connecting two-way talk"));
    }, options.connectTimeoutMs);
    const finish = (callback: () => void, preserveConnection = false): void => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (!preserveConnection) close();
      callback();
    };
    const fail = (error: unknown): void => {
      const normalized = normalizeMediaConnectionError(
        error,
        "peer_failed",
        "Two-way talk connection failed",
      );
      if (settled) {
        close();
        options.onFailure(normalized);
        return;
      }
      trace?.finish(peer, mediaConnectionErrorCode(normalized));
      finish(() => reject(normalized));
    };
    rejectPending = fail;
    const maybeResolve = (): void => {
      if (peer.connectionState === "connected") {
        trace?.finish(peer);
        finish(() => resolve({ signalingPath, close }), true);
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed") fail(new Error("WebRTC failed"));
      else maybeResolve();
    };
    peer.oniceconnectionstatechange = () => {
      if (peer.iceConnectionState === "failed")
        fail(new Error("WebRTC ICE failed"));
    };
    const sendCandidate = async (
      candidate: RTCIceCandidateInit,
    ): Promise<void> => {
      if (closed) return;
      if (!sessionId) {
        localCandidates.push(candidate);
        return;
      }
      await options.signaling.sendCandidate(sessionId, candidate);
    };
    peer.onicecandidate = (event) => {
      if (!event.candidate?.candidate) return;
      void sendCandidate(event.candidate.toJSON()).catch(fail);
    };

    const handleEvent = async (event: WebRtcSignalingEvent): Promise<void> => {
      if (closed) return;
      try {
        if (event.type === "session") {
          trace?.session(event.path);
          sessionId = event.sessionId;
          signalingPath = event.path;
          options.onSignalingPath(event.path);
          await Promise.all(localCandidates.splice(0).map(sendCandidate));
        } else if (event.type === "answer") {
          trace?.answer(event.answer);
          if (!answerAcceptsOutgoingAudio(event.answer)) {
            trace?.audioRejected();
            fail(new Error("Camera did not accept outgoing audio"));
            return;
          }
          await peer.setRemoteDescription({
            type: "answer",
            sdp: event.answer,
          });
          trace?.description();
          await Promise.all(remoteCandidates.splice(0).map(addRemoteCandidate));
        } else if (event.type === "candidate") {
          trace?.candidate(event.candidate.candidate);
          if (peer.remoteDescription) await addRemoteCandidate(event.candidate);
          else remoteCandidates.push(event.candidate);
        } else {
          fail(new Error(event.message || "Talk signaling failed"));
        }
      } catch (error) {
        fail(error);
      }
    };

    void (async () => {
      try {
        const [track] = options.localStream.getAudioTracks();
        if (!track)
          throw new Error("Microphone did not provide an audio track");
        microphone = peer.addTransceiver(track, {
          direction: "sendonly",
          streams: [options.localStream],
        });
        const offer = await peer.createOffer();
        await peer.setLocalDescription(offer);
        if (closed) return;
        const localOffer = signalingOffer(peer, offer, localCandidates);
        unsubscribe = await options.signaling.subscribe(
          localOffer,
          (event) => void handleEvent(event),
        );
        if (closed) unsubscribe();
      } catch (error) {
        fail(error);
      }
    })();
  });
}
