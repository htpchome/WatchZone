import { expect, test } from "@playwright/test";
import type { WebRtcAttemptSummary } from "../../src/core/webrtc-attempt-diagnostics";
import type { WebRtcSignalingEvent } from "../../src/core/webrtc-peer-connection";

test("talk connects when the relay sends candidates without a media identifier", async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === "webkit") await context.grantPermissions(["microphone"]);
  await page.goto("/");
  const result = await page.evaluate(async (useCapture) => {
    const modulePath = "/src/core/webrtc-peer-connection.ts";
    const { createWebRtcTalkPeerConnection } = await import(modulePath);
    // WebKit exposes its local ICE path after granting access to capture.
    const audio = useCapture ? undefined : new AudioContext();
    const microphone =
      audio?.createMediaStreamDestination().stream ??
      (await navigator.mediaDevices.getUserMedia({ audio: true }));
    const relay = new RTCPeerConnection();
    const abort = new AbortController();
    const candidates: RTCIceCandidateInit[] = [];
    const traces: WebRtcAttemptSummary[] = [];
    let candidateCount = 0;
    let unsubscribeCount = 0;
    try {
      const talk = await createWebRtcTalkPeerConnection({
        configuration: {},
        reportAttempt: (trace: WebRtcAttemptSummary) => traces.push(trace),
        connectTimeoutMs: 10_000,
        localStream: microphone,
        signal: abort.signal,
        onFailure: (error: Error) => {
          throw error;
        },
        onSignalingPath: () => undefined,
        signaling: {
          sendCandidate: async (
            _id: string,
            candidate: RTCIceCandidateInit,
          ) => {
            if (relay.remoteDescription) await relay.addIceCandidate(candidate);
            else candidates.push(candidate);
          },
          subscribe: async (
            offer: string,
            deliver: (event: WebRtcSignalingEvent) => void,
          ) => {
            relay.onicecandidate = ({ candidate }) => {
              if (!candidate?.candidate) return;
              candidateCount++;
              deliver({
                type: "candidate",
                candidate: { candidate: candidate.candidate },
              });
            };
            deliver({
              type: "session",
              sessionId: "talk",
              path: "home_assistant:shared_input",
            });
            await relay.setRemoteDescription({ type: "offer", sdp: offer });
            for (const candidate of candidates)
              await relay.addIceCandidate(candidate);
            const answer = await relay.createAnswer();
            await relay.setLocalDescription(answer);
            deliver({ type: "answer", answer: answer.sdp! });
            return () => unsubscribeCount++;
          },
        },
      });
      talk.close();
      talk.close();
      return { candidateCount, unsubscribeCount, traces };
    } finally {
      abort.abort();
      relay.close();
      for (const track of microphone.getTracks()) track.stop();
      await audio?.close();
    }
  }, browserName === "webkit");

  expect(result.candidateCount).toBeGreaterThan(0);
  expect(result.unsubscribeCount).toBe(1);
  expect(result.traces).toEqual([
    expect.objectContaining({
      path: "home_assistant:shared_input",
      phase: "description",
      peer_state: "connected",
      candidate_types: expect.arrayContaining(["host"]),
    }),
  ]);
});
