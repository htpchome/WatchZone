import type HlsType from "hls.js";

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
  type RemotePlaybackSourceAlternative,
} from "../../core/remote-playback";
import type {
  RecordedMediaRequest,
  RecordedMediaSource,
} from "../../core/recorded-media";

const HLS_CONTENT_TYPE = "application/vnd.apple.mpegurl";
const HLS_MAX_BUFFER_LENGTH_SECONDS = 10;
const HLS_MAX_BUFFER_SIZE_BYTES = 20_000_000;
const SIGNED_FRIGATE_URL_CACHE_LIMIT = 256;
const SOURCE_READY_TIMEOUT_MS = 12_000;
let hlsModuleLoad:
  Promise<typeof import("hls.js/dist/hls.light.mjs")> | undefined;

export type RecordedHlsEngine = "hls_js" | "native";

interface PlaybackRestoreState {
  readonly currentTime: number;
  readonly muted: boolean;
  readonly volume: number;
  readonly paused: boolean;
}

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
  private _hls?: HlsType;
  private _cancelPlaybackStart?: () => void;
  private _runtimeRepackagingFallback?: () => void;
  private readonly _signedFrigateUrls = new Map<string, string>();

  public constructor(
    private readonly _api: () => HomeAssistantApi | undefined,
    private readonly _onError: () => void,
    private readonly _onReady: () => void,
    private readonly _onRemotePlaybackAvailabilityChanged: (
      available: boolean,
    ) => void = () => undefined,
    private readonly _onRepackagingFallback: () => void = () => undefined,
  ) {}

  public async load(
    video: HTMLVideoElement,
    request: RecordedMediaRequest,
    restore?: PlaybackRestoreState,
  ): Promise<void> {
    const generation = ++this._generation;
    this._runtimeRepackagingFallback = undefined;
    this._cancelPlaybackStart?.();
    this._clearSource(video);
    setMediaElementMuted(video, true);
    suppressNativePictureInPicture(video);

    const sources = orderedSources(request).filter(
      ({ remote_playback_only, repackaging_only, transport }) =>
        !remote_playback_only &&
        (!repackaging_only ||
          (request.repackagingEnabled === true && transport === "hls")),
    );
    let repackagingFallbackReported = false;
    const reportRepackagingFallback = (): void => {
      if (repackagingFallbackReported) return;
      repackagingFallbackReported = true;
      this._onRepackagingFallback();
    };
    if (
      request.repackagingEnabled &&
      (request.presentation === "review" ||
        request.presentation === "recording") &&
      !sources.some(({ repackaging_only }) => repackaging_only)
    ) {
      reportRepackagingFallback();
    }
    const receiverOnly = request.sources.filter(
      ({ remote_playback_only }) => remote_playback_only,
    );
    const remoteSources =
      receiverOnly.length > 0
        ? receiverOnly
        : request.sources.filter(
            ({ remote_playback_only, repackaging_only, transport }) =>
              !remote_playback_only &&
              !repackaging_only &&
              transport === "file",
          );
    for (const source of sources) {
      if (generation !== this._generation) return;
      try {
        await this._trySource(video, source, generation, remoteSources);
        if (generation !== this._generation) return;
        if (restore) {
          const duration = Number.isFinite(video.duration)
            ? video.duration
            : restore.currentTime;
          video.currentTime = Math.max(
            0,
            Math.min(restore.currentTime, duration),
          );
          video.defaultMuted = restore.muted;
          video.muted = restore.muted;
          video.volume = restore.volume;
        }
        if (restore?.paused) video.pause();
        else await this._startPlayback(video);
        if (generation !== this._generation) return;
        if (source.repackaging_only) {
          this._runtimeRepackagingFallback = () => {
            if (generation !== this._generation) return;
            this._runtimeRepackagingFallback = undefined;
            const state: PlaybackRestoreState = {
              currentTime: video.currentTime,
              muted: video.muted,
              volume: video.volume,
              paused: video.paused,
            };
            reportRepackagingFallback();
            if (generation !== this._generation) return;
            void this.load(
              video,
              {
                ...request,
                repackagingEnabled: false,
                sources: request.sources.filter(
                  ({ repackaging_only }) => !repackaging_only,
                ),
              },
              state,
            );
          };
        }
        refreshNativePictureInPictureSuppression(video);
        this._onReady();
        return;
      } catch {
        if (generation !== this._generation) return;
        if (source.repackaging_only) reportRepackagingFallback();
        if (generation !== this._generation) return;
        this._clearSource(video);
      }
    }
    if (generation === this._generation) this._onError();
  }

  public stop(video?: HTMLVideoElement): void {
    this._generation += 1;
    this._runtimeRepackagingFallback = undefined;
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
    remoteSources: readonly RecordedMediaSource[],
  ): Promise<void> {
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

    // Sign the local source while the engine and receiver alternatives prepare.
    // WebKit still needs its alternatives in place when managed media attaches.
    const [url, managed] = await Promise.all([
      this._resolveSourceUrl(source.url),
      loadHlsModule().then(
        async ({ default: Hls }) => {
          if (
            generation !== this._generation ||
            selectRecordedHlsEngine(
              profile,
              Hls.isSupported(),
              nativeSupported,
            ) !== "hls_js"
          ) {
            return undefined;
          }
          const resolvedRemoteSources = await Promise.all(
            remoteSources.map(async (remoteSource) => ({
              contentType: remoteSource.content_type,
              url: await this._resolveSourceUrl(remoteSource.url),
            })),
          );
          return { Hls, remoteSources: resolvedRemoteSources };
        },
        (error: unknown) => {
          if (!nativeSupported || source.repackaging_only) throw error;
          return undefined;
        },
      ),
    ]);
    if (generation !== this._generation) {
      throw new DOMException("Playback superseded", "AbortError");
    }
    if (!managed) {
      if (nativeSupported && !source.repackaging_only) {
        return this._loadNativeSource(video, url, generation);
      }
      throw new Error("HLS playback is unavailable");
    }

    try {
      await this._loadManagedHls(
        video,
        url,
        generation,
        managed.Hls,
        managed.remoteSources,
      );
      return;
    } catch (error) {
      if (generation === this._generation) this._destroyHls();
      throw error;
    }
  }

  private async _loadManagedHls(
    video: HTMLVideoElement,
    url: string,
    generation: number,
    Hls: typeof HlsType,
    remoteSources: readonly RemotePlaybackSourceAlternative[],
  ): Promise<void> {
    const hls = new Hls({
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
    const ready = waitForMediaReady(video, generation, () => this._generation);
    if (remoteSources.length > 0) {
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (generation !== this._generation || this._hls !== hls) return;
        setRemotePlaybackSourceAlternatives(video, remoteSources);
        this._onRemotePlaybackAvailabilityChanged(true);
      });
    }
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
      if (data.fatal && this._hls === hls) {
        if (this._runtimeRepackagingFallback)
          this._runtimeRepackagingFallback();
        else this._onError();
      }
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

  private _destroyHls(): void {
    this._hls?.destroy();
    this._hls = undefined;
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
    !request.sources.some(
      ({ transport, remote_playback_only, repackaging_only }) =>
        transport === "hls" &&
        !remote_playback_only &&
        (!repackaging_only || request.repackagingEnabled === true),
    )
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
    return sources.filter(
      ({ transport, repackaging_only }) =>
        transport === "hls" && !repackaging_only,
    );
  }
  return sources.sort((left, right) => {
    if (request.repackagingEnabled) {
      const priority =
        Number(Boolean(right.repackaging_only)) -
        Number(Boolean(left.repackaging_only));
      if (priority) return priority;
    }
    const leftPreferred = left.transport === request.preferredTransport;
    const rightPreferred = right.transport === request.preferredTransport;
    return Number(rightPreferred) - Number(leftPreferred);
  });
}

function waitForMediaReady(
  video: HTMLVideoElement,
  generation: number,
  currentGeneration: () => number,
): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      clearTimeout(timeout);
      video.removeEventListener("loadeddata", ready);
      video.removeEventListener("error", failed);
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
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Recorded media timed out"));
    }, SOURCE_READY_TIMEOUT_MS);
    video.addEventListener("loadeddata", ready, { once: true });
    video.addEventListener("error", failed, { once: true });
  });
}
