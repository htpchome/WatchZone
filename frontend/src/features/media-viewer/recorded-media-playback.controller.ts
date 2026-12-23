import type HlsType from "hls.js";
import {
  recordDiagnostic,
  type DiagnosticEventCode,
  type DiagnosticEvent,
} from "../../core/diagnostics";
import { APP_NAME, INTEGRATION_ID } from "../../core/constants";

import {
  detectClientProfile,
  type ClientProfile,
} from "../../core/client-profile";
import type { HomeAssistantApi } from "../../core/home-assistant";
import {
  playMediaElement,
  setMediaElementMuted,
} from "../../core/media-playback";
import {
  refreshNativePictureInPictureSuppression,
  suppressNativePictureInPicture,
} from "../../core/picture-in-picture";
import {
  airPlayPickerSupported,
  clearRemotePlaybackSourceAlternative,
  setRemotePlaybackSourceAlternatives,
  suspendAirPlay,
} from "../../core/remote-playback";
import type {
  RecordedMediaRequest,
  RecordedMediaSource,
} from "../../core/recorded-media";
import { openMediaNetworkBroker, type MediaNetworkBroker } from "./hls-network";
import { createHlsNetworkLoader } from "./hls-network/loader";

const HLS_CONTENT_TYPE = "application/vnd.apple.mpegurl";
const HLS_MAX_BUFFER_LENGTH_SECONDS = 10;
const HLS_MAX_BUFFER_SIZE_BYTES = 20_000_000;
const SIGNED_FRIGATE_URL_CACHE_LIMIT = 256;
const SOURCE_READY_TIMEOUT_MS = 12_000;
let hlsModuleLoad:
  Promise<typeof import("hls.js/dist/hls.light.mjs")> | undefined;
let networkFallbackReported = false;

export type RecordedHlsEngine = "hls_js" | "native";

/** Keeps Catalyst native-only while preferring managed HLS elsewhere. */
export function selectRecordedHlsEngine(
  profile: Pick<ClientProfile, "isCatalyst">,
  hlsJsSupported: boolean,
  nativeSupported: boolean,
): RecordedHlsEngine | undefined {
  if (profile.isCatalyst) return nativeSupported ? "native" : undefined;
  if (hlsJsSupported) return "hls_js";
  return nativeSupported ? "native" : undefined;
}

/** Returns an exact signable HA Frigate path without an inherited signature. */
export function resolveUnsignedFrigatePath(
  url: string,
  origin: string,
): string | undefined {
  try {
    const resolvedOrigin = new URL(origin);
    const resolvedUrl = new URL(url, resolvedOrigin);
    if (resolvedUrl.origin !== resolvedOrigin.origin) return undefined;
    if (!resolvedUrl.pathname.startsWith("/api/frigate/")) return undefined;
    resolvedUrl.searchParams.delete("authSig");
    return `${resolvedUrl.pathname}${resolvedUrl.search}`;
  } catch {
    return undefined;
  }
}

/** Owns recorded-source selection, startup, fallback, and complete cleanup. */
export class RecordedMediaPlaybackController {
  private _generation = 0;
  private _diagnosticRequest?: RecordedMediaRequest;
  private _diagnosticStarted = 0;
  private _loadingGeneration?: number;
  private _transportError?: Error;
  private _hls?: HlsType;
  private _networkBroker?: MediaNetworkBroker;
  private _networkStartup?: AbortController;
  private _cancelPlaybackStart?: () => void;
  private readonly _signedFrigateUrls = new Map<string, string>();

  public constructor(
    private readonly _api: () => HomeAssistantApi | undefined,
    private readonly _onError: () => void,
    private readonly _onReady: (fallback: boolean) => void,
    private readonly _onRemotePlaybackAvailabilityChanged: (
      available: boolean,
    ) => void = () => undefined,
  ) {}

  public async load(
    video: HTMLVideoElement,
    request: RecordedMediaRequest,
  ): Promise<void> {
    const generation = ++this._generation;
    this._diagnosticRequest = request;
    this._diagnosticStarted = performance.now();
    this.recordDiagnostic("recorded_loading");
    this._loadingGeneration = generation;
    try {
      this._cancelPlaybackStart?.();
      this._clearSource(video);
      setMediaElementMuted(video, true);
      suppressNativePictureInPicture(video);

      const sources = orderedSources(request).filter(
        ({ remote_playback_only }) => !remote_playback_only,
      );
      const receiverOnly = request.sources.filter(
        ({ remote_playback_only }) => remote_playback_only,
      );
      const remoteSources =
        receiverOnly.length > 0
          ? receiverOnly
          : request.sources.filter(
              ({ remote_playback_only, transport }) =>
                !remote_playback_only && transport === "file",
            );
      let failedSources = 0;
      for (const source of sources) {
        if (generation !== this._generation) return;
        this._transportError = undefined;
        try {
          await this._trySource(
            video,
            source,
            generation,
            request.networkIsolation === true,
          );
          if (generation !== this._generation) return;
          if (this._transportError) throw this._transportError;
          await this._startPlayback(video);
          if (this._transportError) throw this._transportError;
          if (generation !== this._generation) return;
          refreshNativePictureInPictureSuppression(video);
          this.recordDiagnostic("recorded_ready", {
            transport: source.transport,
          });
          void this._prepareReceiverSources(video, remoteSources, generation);
          this._onReady(failedSources > 0);
          return;
        } catch {
          if (generation !== this._generation) return;
          failedSources += 1;
          this.recordDiagnostic("recorded_source_failed", {
            transport: source.transport,
            reason:
              video.error?.code === 3
                ? "decode_error"
                : video.error?.code === 2
                  ? "network_error"
                  : "transport_failed",
          });
          this._clearSource(video);
        }
      }
      if (generation === this._generation) {
        this.recordDiagnostic("recorded_failed", {
          reason: "transport_failed",
        });
        this._onError();
      }
    } finally {
      if (this._loadingGeneration === generation)
        this._loadingGeneration = undefined;
    }
  }

  public recordDiagnostic(
    event: DiagnosticEventCode,
    details: Partial<DiagnosticEvent> = {},
  ): void {
    const request = this._diagnosticRequest;
    if (!request) return;
    recordDiagnostic(this._api(), {
      event,
      media: request.presentation,
      entity_id: request.timeline?.entityId ?? request.history?.entityId,
      elapsed_ms: performance.now() - this._diagnosticStarted,
      ...details,
    });
  }

  public stop(video?: HTMLVideoElement): void {
    this._diagnosticRequest = undefined;
    this._generation += 1;
    this._cancelPlaybackStart?.();
    if (video) this._clearSource(video);
    else this._destroyHls();
  }

  /** Ensures managed HLS resumes fragment loading for an unbuffered seek. */
  public resumeAfterSeek(): void {
    this._hls?.resumeBuffering();
  }

  private _startPlayback(video: HTMLVideoElement): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: unknown): void => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        video.removeEventListener("error", failed);
        if (this._cancelPlaybackStart === cancel) {
          this._cancelPlaybackStart = undefined;
        }
        if (error !== undefined) reject(error);
        else resolve();
      };
      const cancel = (): void =>
        finish(new DOMException("Playback superseded", "AbortError"));
      const failed = (): void =>
        finish(video.error ?? new Error("Recorded media failed to play"));
      const timeout = window.setTimeout(
        () => finish(new Error("Recorded media did not start playing")),
        SOURCE_READY_TIMEOUT_MS,
      );
      this._cancelPlaybackStart = cancel;
      video.addEventListener("error", failed, { once: true });
      void playMediaElement(video).then(
        () => finish(),
        (error: unknown) =>
          finish(error ?? new Error("Recorded media failed to play")),
      );
    });
  }

  private async _trySource(
    video: HTMLVideoElement,
    source: RecordedMediaSource,
    generation: number,
    useNetworkIsolation: boolean,
  ): Promise<void> {
    const api = this._api();
    if (source.archive_clip_id) {
      if (!api || !source.archive_entity_id || !source.quality)
        throw new Error("Archive playback is unavailable");
      source = await api.callWS<RecordedMediaSource>({
        type: `${INTEGRATION_ID}/recorded_media/resolve_clip`,
        entity_id: source.archive_entity_id,
        clip_id: source.archive_clip_id,
        quality: source.quality,
      });
      if (generation !== this._generation) return;
    }
    if (source.transport === "file") {
      const url = await this._resolveSourceUrl(source.url);
      return this._loadNativeSource(video, url, generation);
    }

    const profile = detectClientProfile();
    const nativeSupported = Boolean(
      video.canPlayType(source.content_type || HLS_CONTENT_TYPE),
    );
    if (profile.isCatalyst) {
      if (!nativeSupported) {
        throw new Error("Native HLS playback is unavailable");
      }
      const url = await this._resolveSourceUrl(source.url);
      return this._loadNativeSource(video, url, generation);
    }

    const [url, Hls] = await Promise.all([
      this._resolveSourceUrl(source.url),
      loadHlsModule().then(
        ({ default: Hls }) =>
          selectRecordedHlsEngine(
            profile,
            Hls.isSupported(),
            nativeSupported,
          ) === "hls_js"
            ? Hls
            : undefined,
        (error: unknown) => {
          if (!nativeSupported) throw error;
          return undefined;
        },
      ),
    ]);
    if (generation !== this._generation) {
      throw new DOMException("Playback superseded", "AbortError");
    }
    if (!Hls) {
      if (nativeSupported) {
        return this._loadNativeSource(video, url, generation);
      }
      throw new Error("HLS playback is unavailable");
    }

    try {
      await this._loadManagedHls(
        video,
        url,
        generation,
        Hls,
        useNetworkIsolation,
      );
      return;
    } catch (error) {
      if (generation === this._generation) this._destroyHls();
      throw error;
    }
  }

  private async _prepareReceiverSources(
    video: HTMLVideoElement,
    remoteSources: readonly RecordedMediaSource[],
    generation: number,
  ): Promise<void> {
    const hls = this._hls;
    if (
      !hls ||
      remoteSources.length === 0 ||
      (!airPlayPickerSupported(video) &&
        (detectClientProfile().isIOS ||
          typeof video.remote?.prompt !== "function"))
    ) {
      return;
    }
    const results = await Promise.allSettled(
      remoteSources.map(async ({ content_type, url }) => ({
        contentType: content_type,
        url: await this._resolveSourceUrl(url),
      })),
    );
    const alternatives = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );
    if (
      generation !== this._generation ||
      this._hls !== hls ||
      !alternatives.length
    )
      return;
    const install = (): void => {
      if (generation !== this._generation || this._hls !== hls) return;
      setRemotePlaybackSourceAlternatives(video, alternatives);
      this._onRemotePlaybackAvailabilityChanged(true);
    };
    install();
    hls.on((hls.constructor as typeof HlsType).Events.MEDIA_ATTACHED, install);
  }

  private async _loadManagedHls(
    video: HTMLVideoElement,
    url: string,
    generation: number,
    Hls: typeof HlsType,
    useNetworkIsolation: boolean,
  ): Promise<void> {
    const startup = new AbortController();
    this._networkStartup = startup;
    const api = useNetworkIsolation ? this._api() : undefined;
    let broker: MediaNetworkBroker | undefined;
    if (api) {
      try {
        broker = await openMediaNetworkBroker(
          api,
          () => {
            if (
              generation !== this._generation ||
              this._networkStartup !== startup
            )
              return;
            this._failHls(
              generation,
              new Error("Recorded-media network worker failed."),
            );
          },
          startup.signal,
        );
      } catch {
        if (startup.signal.aborted || generation !== this._generation)
          throw new DOMException("Playback superseded", "AbortError");
        if (!networkFallbackReported) {
          networkFallbackReported = true;
          console.warn(
            APP_NAME,
            "Recorded-media download isolation could not start; using regular HLS playback.",
          );
        }
      }
    }
    if (startup.signal.aborted || generation !== this._generation) {
      broker?.close();
      throw new DOMException("Playback superseded", "AbortError");
    }
    this._networkBroker = broker;
    const isolatedLoader = broker
      ? createHlsNetworkLoader(
          broker,
          async (requestUrl) =>
            (await this._signedFrigateRequestUrl(requestUrl)) ?? requestUrl,
        )
      : undefined;
    const hls = new Hls({
      ...(isolatedLoader
        ? { fLoader: isolatedLoader, pLoader: isolatedLoader }
        : {}),
      progressive: true,
      maxBufferLength: HLS_MAX_BUFFER_LENGTH_SECONDS,
      maxBufferSize: HLS_MAX_BUFFER_SIZE_BYTES,
      preferManagedMediaSource: managedMediaSourceAvailable(),
      xhrSetup: async (xhr, requestUrl) => {
        const signedUrl = await this._signedFrigateRequestUrl(requestUrl);
        xhr.open("GET", signedUrl ?? requestUrl, true);
      },
      fetchSetup: async ({ url }, initParams: RequestInit) => {
        const signedUrl = await this._signedFrigateRequestUrl(url);
        return new Request(signedUrl ?? url, initParams);
      },
    });
    this._hls = hls;
    const ready = waitForMediaReady(
      video,
      generation,
      () => this._generation,
      startup.signal,
    );
    hls.attachMedia(video);
    hls.loadSource(url);
    await new Promise<void>((resolve, reject) => {
      const startupError = (
        _event: string,
        data: {
          readonly error?: Error;
          readonly fatal: boolean;
        },
      ): void => {
        if (!data.fatal) return;
        hls.off(Hls.Events.ERROR, startupError);
        reject(data.error ?? new Error("HLS playback failed"));
      };
      hls.on(Hls.Events.ERROR, startupError);
      void ready.then(
        () => {
          hls.off(Hls.Events.ERROR, startupError);
          resolve();
        },
        (error: unknown) => {
          hls.off(Hls.Events.ERROR, startupError);
          reject(error);
        },
      );
    });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal && this._hls === hls)
        this._failHls(
          generation,
          data.error ?? new Error("HLS playback failed"),
        );
    });
  }

  private _loadNativeSource(
    video: HTMLVideoElement,
    url: string,
    generation: number,
  ): Promise<void> {
    if (generation !== this._generation) {
      throw new DOMException("Playback superseded", "AbortError");
    }
    if (airPlayPickerSupported(video)) suspendAirPlay(video);
    else video.disableRemotePlayback = false;
    video.src = url;
    this._onRemotePlaybackAvailabilityChanged(true);
    video.load();
    return waitForMediaReady(video, generation, () => this._generation);
  }

  private async _resolveSourceUrl(path: string): Promise<string> {
    const api = this._api();
    if (!api) return path;
    const frigateUrl = await this._signedFrigateRequestUrl(
      api.resolveUrl(path),
    );
    if (frigateUrl) return frigateUrl;
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path,
        expires: 3600,
      });
      return api.resolveUrl(signed.path ?? path);
    } catch {
      return api.resolveUrl(path);
    }
  }

  private async _signedFrigateRequestUrl(
    requestUrl: string,
  ): Promise<string | undefined> {
    const api = this._api();
    if (!api) return undefined;
    const origin = new URL(api.resolveUrl("/"), window.location.href).origin;
    const path = resolveUnsignedFrigatePath(requestUrl, origin);
    if (!path) return undefined;

    const cached = this._signedFrigateUrls.get(path);
    if (cached) return cached;
    try {
      const signed = await api.callWS<{ readonly path?: string }>({
        type: "auth/sign_path",
        path,
        expires: 3600,
      });
      const url = api.resolveUrl(signed.path ?? path);
      if (this._signedFrigateUrls.size >= SIGNED_FRIGATE_URL_CACHE_LIMIT) {
        const oldest = this._signedFrigateUrls.keys().next().value;
        if (oldest !== undefined) this._signedFrigateUrls.delete(oldest);
      }
      this._signedFrigateUrls.set(path, url);
      return url;
    } catch {
      return undefined;
    }
  }

  private _clearSource(video: HTMLVideoElement): void {
    this._destroyHls();
    if (airPlayPickerSupported(video)) suspendAirPlay(video);
    else video.disableRemotePlayback = false;
    video.pause();
    clearRemotePlaybackSourceAlternative(video);
    video.removeAttribute("src");
    this._onRemotePlaybackAvailabilityChanged(false);
    video.load();
  }

  private _failHls(generation: number, error: Error): void {
    if (generation !== this._generation) return;
    this._transportError = error;
    this._cancelPlaybackStart?.();
    this._destroyHls();
    // Startup retains normal source fallback; active playback reports one failure.
    if (this._loadingGeneration !== generation) {
      this.recordDiagnostic("recorded_failed", { reason: "transport_failed" });
      this._onError();
    }
  }

  private _destroyHls(): void {
    this._networkStartup?.abort();
    this._networkStartup = undefined;
    this._hls?.destroy();
    this._hls = undefined;
    this._networkBroker?.close();
    this._networkBroker = undefined;
  }
}

function managedMediaSourceAvailable(): boolean {
  return "ManagedMediaSource" in globalThis;
}

/** Warm the large HLS fallback chunk while the concrete dialog is loading. */
export async function preloadRecordedMediaPlayback(
  request: RecordedMediaRequest,
): Promise<void> {
  if (
    request.kind !== "video" ||
    detectClientProfile().isCatalyst ||
    !request.sources.some(({ transport }) => transport === "hls")
  ) {
    return;
  }
  try {
    await loadHlsModule();
  } catch {
    // Normal source fallback remains authoritative when the chunk cannot load.
  }
}

function loadHlsModule(): Promise<typeof import("hls.js/dist/hls.light.mjs")> {
  hlsModuleLoad ??= import("hls.js/dist/hls.light.mjs");
  return hlsModuleLoad;
}

function orderedSources(request: RecordedMediaRequest): RecordedMediaSource[] {
  const sources = [...request.sources];
  if (detectClientProfile().isCatalyst) {
    // Export-only native MP4 experiment. Other Catalyst media stays HLS-only;
    // files use the existing native video path, never hls.js or MediaSource.
    return sources.filter(
      ({ transport, content_type }) =>
        transport === "hls" ||
        (request.presentation === "export" &&
          transport === "file" &&
          content_type.split(";")[0].trim().toLowerCase() === "video/mp4"),
    );
  }
  return sources.sort((left, right) => {
    const leftPreferred = left.transport === request.preferredTransport;
    const rightPreferred = right.transport === request.preferredTransport;
    return Number(rightPreferred) - Number(leftPreferred);
  });
}

function waitForMediaReady(
  video: HTMLVideoElement,
  generation: number,
  currentGeneration: () => number,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted)
    return Promise.reject(
      new DOMException("Playback superseded", "AbortError"),
    );
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timeout);
      video.removeEventListener("loadeddata", ready);
      video.removeEventListener("error", failed);
      signal?.removeEventListener("abort", canceled);
    };
    const ready = (): void => {
      cleanup();
      if (generation === currentGeneration()) resolve();
      else reject(new DOMException("Playback superseded", "AbortError"));
    };
    const failed = (): void => {
      cleanup();
      reject(video.error ?? new Error("Recorded media failed to load"));
    };
    const canceled = (): void => {
      cleanup();
      reject(new DOMException("Playback superseded", "AbortError"));
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Recorded media timed out"));
    }, SOURCE_READY_TIMEOUT_MS);
    video.addEventListener("loadeddata", ready, { once: true });
    video.addEventListener("error", failed, { once: true });
    signal?.addEventListener("abort", canceled, { once: true });
  });
}
