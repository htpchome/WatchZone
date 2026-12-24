import { recordDiagnostic } from "../../../core/diagnostics";
import {
  getTalkCapability,
  sendTalkCandidate,
  subscribeTalkOffer,
} from "../../../api/talk-signaling";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  createWebRtcTalkPeerConnection,
  type WebRtcSignalingEvent,
} from "../../../core/webrtc-peer-connection";
import { requestWebRtcClientConfiguration } from "../../live/webrtc-client-configuration";
import type { TalkConnection } from "../../talk-source-resolver";

const CONNECT_TIMEOUT_MS = 15_000;

function mapEvent(
  event: import("../../../api/live-signaling").LiveOfferEvent,
): WebRtcSignalingEvent {
  return event.type === "session"
    ? {
        type: "session",
        sessionId: event.session_id,
        path: event.signaling_path,
        fallbackReason: event.signaling_fallback_reason,
      }
    : event;
}

/** Home Assistant talk capability with accelerated Frigate signaling. */
export class HomeAssistantTalkProvider {
  public async supports(
    api: HomeAssistantApi,
    entityId: string,
  ): Promise<boolean> {
    return getTalkCapability(api, "home_assistant", entityId);
  }

  public async connect(
    api: HomeAssistantApi,
    entityId: string,
    signal: AbortSignal,
    onFailure: (error: Error) => void,
  ): Promise<TalkConnection> {
    recordDiagnostic(api);
    const localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    let peer:
      Awaited<ReturnType<typeof createWebRtcTalkPeerConnection>> | undefined;
    try {
      const client = await requestWebRtcClientConfiguration(
        api,
        entityId,
        signal,
        CONNECT_TIMEOUT_MS,
      );
      let attemptedPath: string | undefined;
      const connectAttempt = (forceStandard: boolean) =>
        createWebRtcTalkPeerConnection({
          configuration: client.configuration,
          reportAttempt: (webrtc, elapsed_ms, reason) =>
            recordDiagnostic(api, {
              event: "talk_webrtc_attempt",
              entity_id: entityId,
              elapsed_ms,
              reason,
              webrtc,
            }),
          connectTimeoutMs: CONNECT_TIMEOUT_MS,
          localStream,
          onFailure,
          signal,
          onSignalingPath: (path) => {
            attemptedPath = path;
          },
          signaling: {
            sendCandidate: (sessionId, candidate) =>
              sendTalkCandidate(api, entityId, sessionId, candidate).then(
                () => undefined,
              ),
            subscribe: (offer, callback) =>
              subscribeTalkOffer(
                api,
                "home_assistant",
                entityId,
                offer,
                forceStandard,
                (event) => callback(mapEvent(event)),
              ),
          },
        });

      try {
        peer = await connectAttempt(false);
      } catch (error) {
        if (attemptedPath !== "frigate:trickle_ice" || signal.aborted)
          throw error;
        attemptedPath = undefined;
        peer = await connectAttempt(true);
      }
      return {
        localStream,
        signalingPath: peer.signalingPath,
        close: () => {
          peer?.close();
          for (const track of localStream.getTracks()) track.stop();
        },
        setMicrophoneMuted: (muted) => {
          for (const track of localStream.getAudioTracks())
            track.enabled = !muted;
        },
      };
    } catch (error) {
      peer?.close();
      for (const track of localStream.getTracks()) track.stop();
      throw error;
    }
  }
}
