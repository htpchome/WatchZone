import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { HomeAssistantApi } from "../../../core/home-assistant";
import type { RetainedCameraAudio } from "../../../core/camera-session";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../../../core/config";
import {
  listLiveSources,
  type FrigateGo2RtcLiveSourceDescriptor,
} from "../../../api/live-source";
import type { LiveStreamSelection } from "../../../ui/live-stream-picker";
import {
  type MediaConnectionOptions,
  type MediaSessionLease,
  type MediaSessionSnapshot,
  type MediaTransport,
} from "../../../core/media-session-manager";
import { composedParentElement } from "../../../core/composed-tree";
import { playMediaElement } from "../../../core/media-playback";
import { LiveSourceResolver } from "../../../providers/live-source-resolver";

const ACTIVE_MEDIA_HIDDEN_RETENTION_MS = 120_000;

export type PresentedSource = "fallback" | "webrtc";

interface SessionCallbacks {
  holdOverlay?: () => () => void;
  getInitialMuted(): boolean;
  onActiveVideoChanged?(video: HTMLVideoElement | undefined): void;
}

/** Owns provider leases, retained-source selection, and takeover. */
export class CameraLiveSessionController implements ReactiveController {
  private _api?: HomeAssistantApi;
  private _available = false;
  private _connected = false;
  private _discardSessionsOnRelease = false;
  private _connection: LiveConnectionType = "home_assistant";
  private _disconnectGeneration = 0;
  private _entityId?: string;
  private _frigateSource?: FrigateGo2RtcLiveSourceDescriptor;
  private _frigateSourceFailed = false;
  private _frigateSourcePending = false;
  private _frigateFallback: FrigateFallbackTransport = "mse";
  private _frigateStream?: string;
  private _configuredStream?: string;
  private _streamOverride?: string | null;
  private _streamScope = {};
  private _streamSelectionRequest?: object;
  private _foregroundWebRtcFrameRequest?: number;
  private _hiddenAt?: number;
  private _sourceGeneration = 0;
  private _sourceIntroductionRevision = 0;
  private _fallbackAcquisitionGeneration = 0;
  private _introduceNextFallbackSelection = true;
  private _fallbackLease?: MediaSessionLease;
  private _fallbackSourceKey?: string;
  private _fallbackPendingKey?: string;
  private _fallbackSnapshot: MediaSessionSnapshot = { state: "new" };
  private _fallbackUnsubscribe?: () => void;
  private _lowLatencyHls = true;
  private _retryWebRtcAfterFallbackRecovery = false;
  private _revision = 0;
  private _selected?: PresentedSource;
  private _transport?: MediaTransport;
  private _webRtcDecoded = false;
  private _webRtcAcquisitionGeneration = 0;
  private _introduceNextWebRtcSelection = true;
  private _webRtcLease?: MediaSessionLease;
  private _webRtcPendingKey?: string;
  private _webRtcSnapshot: MediaSessionSnapshot = { state: "new" };
  private _webRtcUnsubscribe?: () => void;
  private readonly _resolver = new LiveSourceResolver();

  public constructor(
    private readonly _host: ReactiveControllerHost,
    private readonly _callbacks: SessionCallbacks,
  ) {
    _host.addController(this);
  }

  public get fallbackVideo(): HTMLVideoElement | undefined {
    return this._fallbackSnapshot.video;
  }

  public readonly acquireFallbackVideoOutput = (
    video: HTMLVideoElement,
  ): void => {
    queueMicrotask(() => {
      const lease = this._fallbackLease;
      const key = this._fallbackSourceKey;
      if (
        !this._connected ||
        this._selected !== "fallback" ||
        this._fallbackSnapshot.video !== video ||
        !key ||
        lease?.key !== key ||
        !lease.acquireVideoOutput
      )
        return;

      let output: MediaSessionLease;
      try {
        output = lease.acquireVideoOutput();
      } catch {
        // The document session budget may already be full.
        return;
      }
      this._clearSelection();
      this._releaseFallback();
      this._adoptFallbackLease(output, false, key);
      this._host.requestUpdate();
    });
  };

  public get streamSelection(): LiveStreamSelection | undefined {
    const { _api: api, _entityId: entityId, _connection: connection } = this;
    if (!api || !entityId || !this._available) return undefined;
    const scope = this._streamScope;
    return {
      scope,
      selected: this._frigateStream ?? "",
      holdOverlay: this._callbacks.holdOverlay,
      load: () => listLiveSources(api, connection, entityId),
      select: async (key) => {
        if (scope !== this._streamScope) return;
        const request = {};
        this._streamSelectionRequest = request;
        if (key === (this._frigateStream ?? "")) return;
        if (connection === "frigate_go2rtc")
          await this._resolver.resolveFrigate(api, entityId, key || undefined);
        if (
          this._streamSelectionRequest !== request ||
          scope !== this._streamScope ||
          !this._connected ||
          !this._available
        )
          return;
        this._streamOverride = key || null;
        this._host.requestUpdate();
      },
    };
  }

  public get failed(): boolean {
    if (this._isFrigateHlsOnly()) {
      return this._fallbackSnapshot.state === "failed";
    }
    return (
      this._webRtcSnapshot.state === "failed" &&
      this._fallbackSnapshot.state === "failed"
    );
  }

  public get revision(): number {
    return this._revision;
  }

  public get effectiveLowLatencyHls(): boolean {
    return this._lowLatencyHls;
  }

  public get selected(): PresentedSource | undefined {
    return this._selected;
  }

  public get sourceIntroductionRevision(): number {
    return this._sourceIntroductionRevision;
  }

  public get transport(): MediaTransport | undefined {
    return this._transport;
  }

  public get webRtcStream(): MediaStream | undefined {
    return this._webRtcSnapshot.stream;
  }

  public get webRtcVideo(): HTMLVideoElement | undefined {
    return this._webRtcSnapshot.video;
  }

  /** Retain the live receive peer while document-scoped talk owns its audio. */
  public retainIncomingAudio(): RetainedCameraAudio | undefined {
    const api = this._api;
    if (!api || !this._webRtcSnapshot.stream) return undefined;
    const lease =
      this._connection === "frigate_go2rtc" && this._entityId
        ? this._resolver.acquireUsableFrigateWebRtc(
            api,
            this._entityId,
            this._frigateStream,
          )
        : this._connection === "home_assistant" && this._entityId
          ? this._resolver.acquireUsableHomeAssistantWebRtc(api, this._entityId)
          : undefined;
    const stream = lease?.getSnapshot().stream;
    if (!lease || !stream) {
      lease?.release();
      return undefined;
    }
    return {
      stream,
      release: () => lease.release(),
    };
  }

  public hostConnected(): void {
    this._disconnectGeneration += 1;
    this._connected = true;
    document.addEventListener("visibilitychange", this._handleVisibilityChange);
    this._sync();
  }

  public hostDisconnected(): void {
    this._connected = false;
    document.removeEventListener(
      "visibilitychange",
      this._handleVisibilityChange,
    );
    const generation = ++this._disconnectGeneration;
    // Home Assistant synchronously reparents cards while entering and leaving
    // dashboard editing. Let that matching reconnect keep the existing lease
    // instead of parking WebRTC and clearing its media element's srcObject.
    queueMicrotask(() => {
      if (this._connected || generation !== this._disconnectGeneration) return;
      if (this._discardSessionsOnRelease) this._discardAll();
      else this._releaseAll();
    });
  }

  public configure(
    api: HomeAssistantApi | undefined,
    entityId: string | undefined,
    available: boolean,
    connection: LiveConnectionType = "home_assistant",
    lowLatencyHls = true,
    frigateFallback: FrigateFallbackTransport = "mse",
    retainWhenInactive = true,
    discardSessionsOnRelease = false,
    configuredStream?: string,
  ): void {
    const becameAvailable = !this._available && available;
    const providerChanged = this._connection !== connection;
    const cameraChanged = this._entityId !== entityId;
    const authChanged = this._api?.identity !== api?.identity;
    if (
      cameraChanged ||
      providerChanged ||
      authChanged ||
      this._configuredStream !== configuredStream
    ) {
      this._configuredStream = configuredStream;
      this._streamOverride = undefined;
      this._streamScope = {};
    }
    const frigateStream =
      this._streamOverride === undefined
        ? configuredStream
        : (this._streamOverride ?? undefined);
    const streamChanged = this._frigateStream !== frigateStream;
    const frigateFallbackChanged =
      this._connection === "frigate_go2rtc" &&
      this._effectiveFrigateFallback() !==
        this._resolver.frigateTransportPolicy(frigateFallback).fallback;
    const identityChanged = cameraChanged || providerChanged || streamChanged;
    const changed =
      authChanged ||
      identityChanged ||
      this._lowLatencyHls !== lowLatencyHls ||
      frigateFallbackChanged;
    this._api = api;
    this._entityId = entityId;
    this._connection = connection;
    this._available = available;
    this._lowLatencyHls = lowLatencyHls;
    this._frigateFallback = frigateFallback;
    this._frigateStream = frigateStream;
    this._discardSessionsOnRelease = discardSessionsOnRelease;
    if (identityChanged) {
      this._sourceGeneration += 1;
      this._frigateSource =
        connection === "frigate_go2rtc" && api && entityId
          ? this._resolver.cachedFrigate(api, entityId, frigateStream)
          : undefined;
      this._frigateSourcePending = false;
      this._frigateSourceFailed = false;
    } else if (becameAvailable) {
      this._frigateSourceFailed = false;
    }
    if (changed || !available) {
      if (
        discardSessionsOnRelease ||
        providerChanged ||
        (!cameraChanged && streamChanged) ||
        (!available && !retainWhenInactive)
      )
        this._discardAll();
      else if (frigateFallbackChanged) {
        if (this._selected === "fallback") this._clearSelection();
        this._releaseFallback(true);
      } else this._releaseAll();
    }
    this._sync();
  }

  public readonly onWebRtcDecoded = (
    event: CustomEvent<HTMLVideoElement>,
  ): void => this.handleWebRtcDecoded(event.detail);

  public handleWebRtcDecoded(video: HTMLVideoElement): void {
    if (
      this._webRtcDecoded ||
      this._webRtcSnapshot.state !== "live" ||
      !this._webRtcSnapshot.stream ||
      this._webRtcSnapshot.video !== video
    )
      return;
    this._webRtcDecoded = true;
    this._webRtcLease?.markUsable();
    this._webRtcSnapshot.timing?.mark("first_frame_decoded");
    this._webRtcSnapshot.timing?.mark("presentation_selected");
    this._select(
      "webrtc",
      this._webRtcSnapshot.transport,
      video,
      this._introduceNextWebRtcSelection,
    );
  }

  private readonly _handleVisibilityChange = (): void => {
    if (document.visibilityState !== "visible") {
      this._hiddenAt = Date.now();
      return;
    }
    const hiddenAt = this._hiddenAt;
    this._hiddenAt = undefined;
    if (
      hiddenAt === undefined ||
      Date.now() - hiddenAt < ACTIVE_MEDIA_HIDDEN_RETENTION_MS ||
      this._selected !== "webrtc" ||
      this._isFrigateHlsOnly()
    )
      return;

    // A retained peer can still report live after the browser or network path
    // stopped producing frames. Restore the normal fresh-load hedge instead
    // of waiting for that peer's failure timeout before HLS may start.
    this._webRtcDecoded = false;
    this._clearSelection();
    this._observeForegroundWebRtcFrame();
    this._syncFallback();
    this._host.requestUpdate();
  };

  private _observeForegroundWebRtcFrame(): void {
    this._cancelForegroundWebRtcFrame();
    const video = this._webRtcSnapshot.video;
    const stream = this._webRtcSnapshot.stream;
    if (!video || !stream) return;
    void playMediaElement(video).catch(() => undefined);
    if (typeof video.requestVideoFrameCallback !== "function") return;
    this._foregroundWebRtcFrameRequest = video.requestVideoFrameCallback(() => {
      this._foregroundWebRtcFrameRequest = undefined;
      if (
        this._connected &&
        this._webRtcSnapshot.video === video &&
        this._webRtcSnapshot.stream === stream
      ) {
        this.handleWebRtcDecoded(video);
      }
    });
  }

  private _cancelForegroundWebRtcFrame(): void {
    const request = this._foregroundWebRtcFrameRequest;
    if (request === undefined) return;
    this._webRtcSnapshot.video?.cancelVideoFrameCallback?.(request);
    this._foregroundWebRtcFrameRequest = undefined;
  }

  public readonly handleWebRtcPresented = (): void => {
    if (this._selected !== "webrtc") return;
    if (
      !this._fallbackLease &&
      !this._fallbackPendingKey &&
      this._fallbackSnapshot.state === "new"
    )
      return;
    this._releaseFallback(true);
    this._host.requestUpdate();
  };

  private _sync(): void {
    if (!this._connected || !this._api || !this._entityId || !this._available) {
      this._releaseAll();
      return;
    }
    if (
      this._connection === "frigate_go2rtc" &&
      this._effectiveFrigateFallback() === "mse" &&
      !this._frigateSource
    ) {
      this._frigateSource = this._resolver.cachedFrigate(
        this._api,
        this._entityId,
        this._frigateStream,
      );
    }
    if (
      this._connection === "frigate_go2rtc" &&
      !this._frigateSource &&
      !this._frigateSourceFailed
    ) {
      if (!this._frigateSourcePending) {
        this._frigateSourcePending = true;
        void this._resolveFrigateSource(
          this._api,
          this._entityId,
          this._frigateStream,
        );
      }
    }
    if (this._isFrigateHlsOnly()) {
      if (this._webRtcLease || this._webRtcPendingKey) {
        this._releaseWebRtc(true);
      }
      this._syncFallback();
      return;
    }
    const webRtcKey =
      this._connection === "frigate_go2rtc"
        ? this._resolver.frigateWebRtcKey(this._entityId, this._frigateStream)
        : this._resolver.homeAssistantWebRtcKey(this._entityId);
    if (
      this._webRtcLease?.key !== webRtcKey &&
      this._webRtcPendingKey !== webRtcKey
    ) {
      this._releaseWebRtc();
      const usableLease =
        this._connection === "frigate_go2rtc"
          ? this._resolver.acquireUsableFrigateWebRtc(
              this._api,
              this._entityId,
              this._frigateStream,
            )
          : this._resolver.acquireUsableHomeAssistantWebRtc(
              this._api,
              this._entityId,
            );
      if (usableLease) {
        this._adoptWebRtcLease(usableLease, true);
      } else {
        this._webRtcPendingKey = webRtcKey;
        const generation = ++this._webRtcAcquisitionGeneration;
        void this._acquireWebRtc(
          this._api,
          this._entityId,
          webRtcKey,
          generation,
        );
      }
    }
    this._syncFallback();
  }

  private async _resolveFrigateSource(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey?: string,
  ): Promise<void> {
    const generation = ++this._sourceGeneration;
    try {
      const source = await this._resolver.resolveFrigate(
        api,
        entityId,
        sourceKey,
      );
      if (generation !== this._sourceGeneration) return;
      this._frigateSourcePending = false;
      this._frigateSourceFailed = false;
      if (
        !this._connected ||
        this._api?.identity !== api.identity ||
        this._entityId !== entityId ||
        this._frigateStream !== sourceKey ||
        this._connection !== "frigate_go2rtc"
      )
        return;
      this._frigateSource = source;
      this._sync();
    } catch (error) {
      if (generation !== this._sourceGeneration) return;
      this._frigateSourcePending = false;
      this._frigateSourceFailed = true;
      const message =
        error instanceof Error
          ? error.message
          : "Frigate source is unavailable";
      if (this._effectiveFrigateFallback() === "mse") {
        this._fallbackSnapshot = { state: "failed", error: message };
      }
      this._host.requestUpdate();
    }
  }

  private async _acquireWebRtc(
    api: HomeAssistantApi,
    entityId: string,
    expectedKey: string,
    generation: number,
  ): Promise<void> {
    try {
      const lease =
        this._connection === "frigate_go2rtc"
          ? await this._resolver.acquireFrigateWebRtc(
              api,
              entityId,
              this._frigateStream,
            )
          : await this._resolver.acquireHomeAssistantWebRtc(api, entityId);
      if (
        !this._connected ||
        generation !== this._webRtcAcquisitionGeneration ||
        this._api?.identity !== api.identity ||
        this._entityId !== entityId ||
        lease.key !== expectedKey
      ) {
        this._releaseUnusedLease(lease);
        return;
      }
      if (this._webRtcLease?.key === expectedKey) {
        this._releaseUnusedLease(lease);
        return;
      }
      this._adoptWebRtcLease(lease, false);
    } catch (error) {
      if (
        generation !== this._webRtcAcquisitionGeneration ||
        !this._connected ||
        this._api?.identity !== api.identity ||
        this._entityId !== entityId
      )
        return;
      this._webRtcSnapshot = {
        state: "failed",
        error: error instanceof Error ? error.message : "Unable to load WebRTC",
      };
      this._host.requestUpdate();
    } finally {
      if (
        generation === this._webRtcAcquisitionGeneration &&
        this._webRtcPendingKey === expectedKey
      ) {
        this._webRtcPendingKey = undefined;
      }
    }
  }

  private _adoptWebRtcLease(
    lease: MediaSessionLease,
    selectUsable: boolean,
  ): void {
    this._introduceNextWebRtcSelection = !selectUsable;
    this._webRtcLease = lease;
    this._webRtcUnsubscribe = lease.subscribe((snapshot) => {
      this._webRtcSnapshot = snapshot;
      this._revision += 1;
      if (snapshot.state === "connecting" || snapshot.state === "failed") {
        this._webRtcDecoded = false;
        this._introduceNextWebRtcSelection = true;
      }
      if (
        snapshot.state === "live" &&
        snapshot.usable === true &&
        snapshot.video &&
        !this._webRtcDecoded
      ) {
        this._webRtcDecoded = true;
        this._select(
          "webrtc",
          snapshot.transport,
          snapshot.video,
          this._introduceNextWebRtcSelection,
        );
      }
      if (snapshot.state === "failed" && this._selected === "webrtc") {
        this._clearSelection();
        this._syncFallback();
      }
      this._host.requestUpdate();
    });
    if (
      selectUsable &&
      this._webRtcSnapshot.state === "live" &&
      this._webRtcSnapshot.usable === true &&
      this._webRtcSnapshot.video
    ) {
      this._webRtcDecoded = true;
      this._select(
        "webrtc",
        this._webRtcSnapshot.transport,
        this._webRtcSnapshot.video,
        false,
      );
    }
  }

  private _syncFallback(): void {
    if (
      this._selected === "webrtc" ||
      !this._api ||
      !this._entityId ||
      !this._available ||
      !this._connected
    )
      return;
    const frigateFallback = this._effectiveFrigateFallback();
    const key =
      this._connection === "frigate_go2rtc"
        ? frigateFallback === "hls"
          ? this._resolver.frigateHlsKey(
              this._entityId,
              this._frigateStream,
              this._lowLatencyHls,
            )
          : this._frigateSource
            ? this._resolver.frigateMseKey(this._frigateSource)
            : undefined
        : this._resolver.homeAssistantHlsKey(
            this._entityId,
            this._lowLatencyHls,
          );
    if (!key) return;
    if (this._fallbackSourceKey === key || this._fallbackPendingKey === key)
      return;
    this._releaseFallback();
    const options = {
      initialMuted: this._callbacks.getInitialMuted(),
      lowLatencyHls: this._lowLatencyHls,
      nativeHlsOnly: this._isFrigateHlsOnly(),
    };
    const usableLease =
      this._connection === "frigate_go2rtc"
        ? frigateFallback === "hls"
          ? this._resolver.acquireUsableFrigateHls(
              this._api,
              this._entityId,
              this._frigateStream,
              options,
            )
          : this._resolver.acquireUsableFrigateMse(
              this._api,
              this._frigateSource!,
              options,
            )
        : this._resolver.acquireUsableHomeAssistantHls(
            this._api,
            this._entityId,
            options,
          );
    if (usableLease) {
      this._adoptFallbackLease(usableLease, false);
      return;
    }
    this._fallbackPendingKey = key;
    const generation = ++this._fallbackAcquisitionGeneration;
    void this._acquireFallback(
      this._api,
      this._entityId,
      key,
      options,
      frigateFallback,
      generation,
    );
  }

  private async _acquireFallback(
    api: HomeAssistantApi,
    entityId: string,
    expectedKey: string,
    options: MediaConnectionOptions,
    frigateFallback: FrigateFallbackTransport,
    generation: number,
  ): Promise<void> {
    try {
      const lease =
        this._connection === "frigate_go2rtc"
          ? frigateFallback === "hls"
            ? await this._resolver.acquireFrigateHls(
                api,
                entityId,
                this._frigateStream,
                options,
              )
            : this._frigateSource
              ? await this._resolver.acquireFrigateMse(
                  api,
                  entityId,
                  this._frigateSource,
                  options,
                )
              : (() => {
                  throw new Error("Frigate MSE source is unavailable");
                })()
          : await this._resolver.acquireHomeAssistantHls(
              api,
              entityId,
              options,
            );
      if (
        !this._connected ||
        generation !== this._fallbackAcquisitionGeneration ||
        this._api?.identity !== api.identity ||
        this._entityId !== entityId ||
        (this._connection === "frigate_go2rtc"
          ? (this._effectiveFrigateFallback() === "hls"
              ? this._resolver.frigateHlsKey(
                  entityId,
                  this._frigateStream,
                  this._lowLatencyHls,
                )
              : this._frigateSource
                ? this._resolver.frigateMseKey(this._frigateSource)
                : undefined) !== expectedKey
          : this._resolver.homeAssistantHlsKey(
              entityId,
              this._lowLatencyHls,
            ) !== expectedKey) ||
        this._selected === "webrtc"
      ) {
        this._releaseUnusedLease(lease);
        return;
      }
      if (this._fallbackSourceKey === expectedKey) {
        this._releaseUnusedLease(lease);
        return;
      }
      this._adoptFallbackLease(lease, true);
    } catch (error) {
      if (
        generation !== this._fallbackAcquisitionGeneration ||
        !this._connected ||
        this._api?.identity !== api.identity ||
        this._entityId !== entityId
      )
        return;
      this._fallbackSnapshot = {
        state: "failed",
        error:
          error instanceof Error ? error.message : "Unable to load fallback",
      };
      this._host.requestUpdate();
    } finally {
      if (
        generation === this._fallbackAcquisitionGeneration &&
        this._fallbackPendingKey === expectedKey
      ) {
        this._fallbackPendingKey = undefined;
      }
    }
  }

  private _adoptFallbackLease(
    lease: MediaSessionLease,
    introduceInitialSelection: boolean,
    sourceKey = lease.key,
  ): void {
    this._introduceNextFallbackSelection = introduceInitialSelection;
    this._fallbackLease = lease;
    this._fallbackSourceKey = sourceKey;
    this._fallbackUnsubscribe = lease.subscribe((snapshot) => {
      this._fallbackSnapshot = snapshot;
      this._revision += 1;
      if (snapshot.state === "connecting" || snapshot.state === "failed") {
        this._introduceNextFallbackSelection = true;
      }
      if (snapshot.state === "live") {
        lease.markUsable();
        if (!this._selected) {
          snapshot.timing?.mark("presentation_selected");
          this._select(
            "fallback",
            snapshot.transport,
            snapshot.video,
            this._introduceNextFallbackSelection,
          );
        }
        if (this._retryWebRtcAfterFallbackRecovery) {
          this._retryWebRtcAfterFallbackRecovery = false;
          if (
            !this._isFrigateHlsOnly() &&
            this._webRtcSnapshot.state === "failed"
          ) {
            this._webRtcLease?.retry();
          }
        }
      } else if (snapshot.state === "failed" && this._selected === "fallback") {
        this._retryWebRtcAfterFallbackRecovery = !this._isFrigateHlsOnly();
        this._clearSelection();
      }
      this._host.requestUpdate();
    });
  }

  private _select(
    source: PresentedSource,
    transport: MediaTransport | undefined,
    video: HTMLVideoElement | undefined,
    introduceSource: boolean,
  ): void {
    if (introduceSource) this._sourceIntroductionRevision += 1;
    if (source === "webrtc") this._introduceNextWebRtcSelection = false;
    else this._introduceNextFallbackSelection = false;
    this._selected = source;
    this._transport = transport;
    this._callbacks.onActiveVideoChanged?.(video);
    this._host.requestUpdate();
  }

  private _clearSelection(): void {
    this._selected = undefined;
    this._transport = undefined;
    this._callbacks.onActiveVideoChanged?.(undefined);
  }

  private _releaseAll(): void {
    this._clearSelection();
    this._webRtcDecoded = false;
    this._retryWebRtcAfterFallbackRecovery = false;
    this._releaseWebRtc();
    this._releaseFallback();
  }

  private _discardAll(): void {
    this._clearSelection();
    this._webRtcDecoded = false;
    this._retryWebRtcAfterFallbackRecovery = false;
    this._releaseWebRtc(true);
    this._releaseFallback(true);
  }

  private _releaseWebRtc(discard = false): void {
    this._webRtcAcquisitionGeneration += 1;
    this._cancelForegroundWebRtcFrame();
    this._webRtcPendingKey = undefined;
    this._webRtcUnsubscribe?.();
    this._webRtcUnsubscribe = undefined;
    if (discard || this._discardSessionsOnRelease) this._webRtcLease?.discard();
    else this._webRtcLease?.release();
    this._webRtcLease = undefined;
    this._webRtcSnapshot = { state: "new" };
  }

  private _releaseFallback(discard = false): void {
    this._fallbackAcquisitionGeneration += 1;
    this._fallbackPendingKey = undefined;
    const video = this._fallbackSnapshot.video;
    const host = this._host;
    if (video && host instanceof HTMLElement) {
      for (
        let owner = composedParentElement(video);
        owner;
        owner = composedParentElement(owner)
      ) {
        if (owner !== host) continue;
        video.remove();
        break;
      }
    }
    this._fallbackUnsubscribe?.();
    this._fallbackUnsubscribe = undefined;
    if (
      discard ||
      this._discardSessionsOnRelease ||
      this._fallbackLease?.key !== this._fallbackSourceKey
    )
      this._fallbackLease?.discard();
    else this._fallbackLease?.release();
    this._fallbackLease = undefined;
    this._fallbackSourceKey = undefined;
    this._fallbackSnapshot = { state: "new" };
  }

  private _releaseUnusedLease(lease: MediaSessionLease): void {
    if (this._discardSessionsOnRelease) lease.discard();
    else lease.release();
  }

  private _effectiveFrigateFallback(): FrigateFallbackTransport {
    return this._resolver.frigateTransportPolicy(this._frigateFallback)
      .fallback;
  }

  private _isFrigateHlsOnly(): boolean {
    return (
      this._connection === "frigate_go2rtc" &&
      this._resolver.frigateTransportPolicy(this._frigateFallback).hlsOnly
    );
  }
}
