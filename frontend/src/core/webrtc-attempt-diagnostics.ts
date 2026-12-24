import type { MediaConnectionErrorCode } from "./media-connection-error";

type CandidateType = "host" | "srflx" | "prflx" | "relay";
type CandidateProtocol = "tcp" | "udp";
type CandidateAddress =
  | "loopback"
  | "private_172"
  | "private_lan"
  | "shared_ipv4"
  | "ipv6"
  | "other_ipv4"
  | "hostname";

function addressClass(address: string): CandidateAddress {
  if (address === "::1" || address.startsWith("127.")) return "loopback";
  if (address.includes(":")) return "ipv6";
  const [first, second = 0] = address.split(".").map(Number);
  if (first === 172 && second >= 16 && second <= 31) return "private_172";
  if (first === 10 || (first === 192 && second === 168)) return "private_lan";
  if (first === 100 && second >= 64 && second <= 127) return "shared_ipv4";
  return /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(address) ? "other_ipv4" : "hostname";
}

export interface WebRtcAttemptSummary {
  readonly path?:
    | "home_assistant:shared_input"
    | "home_assistant:standard"
    | "frigate:trickle_ice";
  readonly phase:
    "starting" | "session" | "answer" | "audio_rejected" | "description";
  readonly candidate_types: readonly CandidateType[];
  readonly candidate_protocols: readonly CandidateProtocol[];
  readonly candidate_addresses: readonly CandidateAddress[];
  readonly ice_state: RTCIceConnectionState;
  readonly peer_state: RTCPeerConnectionState;
}

export type ReportWebRtcAttempt = (
  summary: WebRtcAttemptSummary,
  elapsedMs: number,
  reason?: MediaConnectionErrorCode,
) => void;

/** Collect classifications only. The SDP and candidate addresses stay in signaling. */
export class WebRtcAttemptDiagnostics {
  private readonly _started = performance.now();
  private readonly _types = new Set<CandidateType>();
  private readonly _protocols = new Set<CandidateProtocol>();
  private readonly _addresses = new Set<CandidateAddress>();
  private _path?: WebRtcAttemptSummary["path"];
  private _phase: WebRtcAttemptSummary["phase"] = "starting";
  private _reported = false;

  public constructor(private readonly _report: ReportWebRtcAttempt) {}

  public session(path: string): void {
    if (
      path === "home_assistant:shared_input" ||
      path === "home_assistant:standard" ||
      path === "frigate:trickle_ice"
    )
      this._path = path;
    if (this._phase === "starting") this._phase = "session";
  }

  public answer(sdp: string): void {
    this._phase = "answer";
    for (const line of sdp.matchAll(/^a=(candidate:[^\r\n]*)/gmu))
      this.candidate(line[1]);
  }

  public audioRejected(): void {
    this._phase = "audio_rejected";
  }

  public description(): void {
    this._phase = "description";
  }

  public candidate(candidate?: string): void {
    if (this._reported || !candidate) return;
    const match =
      /^candidate:\S+\s+\d+\s+(udp|tcp)\s+\d+\s+(\S+)\s+\d+\s+typ\s+(host|srflx|prflx|relay)(?:\s|$)/iu.exec(
        candidate,
      );
    if (!match) return;
    this._protocols.add(match[1]!.toLowerCase() as CandidateProtocol);
    this._addresses.add(addressClass(match[2]!));
    this._types.add(match[3]!.toLowerCase() as CandidateType);
  }

  public finish(
    peer: Pick<RTCPeerConnection, "iceConnectionState" | "connectionState">,
    reason?: MediaConnectionErrorCode,
  ): void {
    if (this._reported) return;
    this._reported = true;
    this._report(
      {
        path: this._path,
        phase: this._phase,
        candidate_types: [...this._types],
        candidate_protocols: [...this._protocols],
        candidate_addresses: [...this._addresses],
        ice_state: peer.iceConnectionState,
        peer_state: peer.connectionState,
      },
      performance.now() - this._started,
      reason,
    );
  }
}
