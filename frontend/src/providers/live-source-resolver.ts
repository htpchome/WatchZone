import type { HomeAssistantApi } from "../core/home-assistant";
import type {
  FrigateFallbackTransport,
  LiveConnectionType,
} from "../core/config";
import {
  resolveLiveSource,
  type FrigateGo2RtcLiveSourceDescriptor,
} from "../api/live-source";
import {
  getMediaSessionManager,
  type MediaConnectionOptions,
  type MediaSessionLease,
} from "../core/media-session-manager";
import { MAX_PROVIDER_CACHE_ENTRIES } from "../core/constants";
import { LruCache } from "../core/lru-cache";
import {
  resolveFrigateLiveTransportPolicy,
  type FrigateLiveTransportPolicy,
} from "./frigate/live/policy";

type HomeAssistantProvider =
  typeof import("./home-assistant/live").HomeAssistantLiveProvider;

let providerPromise: Promise<InstanceType<HomeAssistantProvider>> | undefined;
type FrigateProvider = typeof import("./frigate/live").FrigateLiveProvider;
let frigateProviderPromise: Promise<InstanceType<FrigateProvider>> | undefined;
interface FrigateSourceCacheEntry {
  descriptor?: FrigateGo2RtcLiveSourceDescriptor;
  request: Promise<FrigateGo2RtcLiveSourceDescriptor>;
}

const frigateSources = new WeakMap<
  HomeAssistantApi["identity"],
  LruCache<string, FrigateSourceCacheEntry>
>();

async function getHomeAssistantProvider(): Promise<
  InstanceType<HomeAssistantProvider>
> {
  return (providerPromise ??= import("./home-assistant/live").then(
    ({ HomeAssistantLiveProvider }) => new HomeAssistantLiveProvider(),
  ));
}

async function getFrigateProvider(): Promise<InstanceType<FrigateProvider>> {
  return (frigateProviderPromise ??= import("./frigate/live").then(
    ({ FrigateLiveProvider }) => new FrigateLiveProvider(),
  ));
}

/** Public provider boundary used by camera orchestration and eager prewarm. */
export class LiveSourceResolver {
  public frigateTransportPolicy(
    configuredFallback: FrigateFallbackTransport,
  ): FrigateLiveTransportPolicy {
    return resolveFrigateLiveTransportPolicy(configuredFallback);
  }

  public async resolveFrigate(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey?: string,
  ): Promise<FrigateGo2RtcLiveSourceDescriptor> {
    const cacheKey = `${entityId}:${sourceKey ?? ""}`;
    const sources =
      frigateSources.get(api.identity) ??
      new LruCache<string, FrigateSourceCacheEntry>(MAX_PROVIDER_CACHE_ENTRIES);
    frigateSources.set(api.identity, sources);
    const cached = sources.get(cacheKey);
    if (cached) return cached.request;

    const entry = {} as FrigateSourceCacheEntry;
    entry.request = resolveLiveSource(
      api,
      "frigate_go2rtc",
      entityId,
      sourceKey,
    )
      .then((descriptor) => {
        if (descriptor.type !== "frigate_go2rtc")
          throw new Error("Frigate go2rtc source is unavailable");
        entry.descriptor = descriptor;
        return descriptor;
      })
      .catch((error: unknown) => {
        if (sources.peek(cacheKey) === entry) sources.delete(cacheKey);
        throw error;
      });
    sources.set(cacheKey, entry);
    return entry.request;
  }

  public cachedFrigate(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey?: string,
  ): FrigateGo2RtcLiveSourceDescriptor | undefined {
    return frigateSources
      .get(api.identity)
      ?.get(`${entityId}:${sourceKey ?? ""}`)?.descriptor;
  }

  public connectionKey(
    connection: LiveConnectionType,
    entityId: string,
    descriptor?: FrigateGo2RtcLiveSourceDescriptor,
  ): string {
    return connection === "frigate_go2rtc"
      ? (descriptor?.id ?? `frigate_go2rtc:pending:${entityId}`)
      : `home_assistant:${entityId}`;
  }

  public acquireUsableHomeAssistantWebRtc(
    api: HomeAssistantApi,
    entityId: string,
  ): MediaSessionLease | undefined {
    return getMediaSessionManager().acquireUsable(
      this.homeAssistantWebRtcKey(entityId),
      api,
    );
  }

  public async acquireHomeAssistantWebRtc(
    api: HomeAssistantApi,
    entityId: string,
  ): Promise<MediaSessionLease> {
    return (await getHomeAssistantProvider()).acquireWebRtc(
      api,
      entityId,
      this.homeAssistantWebRtcKey(entityId),
    );
  }

  public async acquireHomeAssistantHls(
    api: HomeAssistantApi,
    entityId: string,
    options: MediaConnectionOptions,
  ): Promise<MediaSessionLease> {
    return (await getHomeAssistantProvider()).acquireHls(
      api,
      entityId,
      this.homeAssistantHlsKey(entityId, options.lowLatencyHls !== false),
      options,
    );
  }

  public acquireUsableHomeAssistantHls(
    api: HomeAssistantApi,
    entityId: string,
    options: MediaConnectionOptions,
  ): MediaSessionLease | undefined {
    return getMediaSessionManager().acquireUsable(
      this.homeAssistantHlsKey(entityId, options.lowLatencyHls !== false),
      api,
      options,
    );
  }

  public homeAssistantWebRtcKey(entityId: string): string {
    return `home_assistant:webrtc:${entityId}`;
  }

  public homeAssistantHlsKey(entityId: string, lowLatencyHls = true): string {
    return lowLatencyHls
      ? `home_assistant:hls:${entityId}`
      : `home_assistant:hls:standard:${entityId}`;
  }

  public frigateWebRtcKey(entityId: string, sourceKey?: string): string {
    return `frigate_go2rtc:${entityId}:${sourceKey ?? "main"}:webrtc`;
  }

  public frigateMseKey(source: FrigateGo2RtcLiveSourceDescriptor): string {
    return `${source.id}:mse`;
  }

  public frigateHlsKey(
    entityId: string,
    sourceKey: string | undefined,
    lowLatencyHls = true,
  ): string {
    const source = `frigate_go2rtc:${entityId}:${sourceKey ?? "main"}`;
    return lowLatencyHls ? `${source}:hls` : `${source}:hls:standard`;
  }

  public acquireUsableFrigateWebRtc(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey?: string,
  ): MediaSessionLease | undefined {
    return getMediaSessionManager().acquireUsable(
      this.frigateWebRtcKey(entityId, sourceKey),
      api,
    );
  }

  public acquireUsableFrigateMse(
    api: HomeAssistantApi,
    source: FrigateGo2RtcLiveSourceDescriptor,
    options: MediaConnectionOptions,
  ): MediaSessionLease | undefined {
    return getMediaSessionManager().acquireUsable(
      this.frigateMseKey(source),
      api,
      options,
    );
  }

  public acquireUsableFrigateHls(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey: string | undefined,
    options: MediaConnectionOptions,
  ): MediaSessionLease | undefined {
    return getMediaSessionManager().acquireUsable(
      this.frigateHlsKey(entityId, sourceKey, options.lowLatencyHls !== false),
      api,
      options,
    );
  }

  public async acquireFrigateWebRtc(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey?: string,
  ): Promise<MediaSessionLease> {
    return (await getFrigateProvider()).acquireWebRtc(
      api,
      entityId,
      this.frigateWebRtcKey(entityId, sourceKey),
      sourceKey,
    );
  }

  public async acquireFrigateMse(
    api: HomeAssistantApi,
    entityId: string,
    source: FrigateGo2RtcLiveSourceDescriptor,
    options: MediaConnectionOptions,
  ): Promise<MediaSessionLease> {
    return (await getFrigateProvider()).acquireMse(
      api,
      entityId,
      this.frigateMseKey(source),
      options,
      source,
    );
  }

  public async acquireFrigateHls(
    api: HomeAssistantApi,
    entityId: string,
    sourceKey: string | undefined,
    options: MediaConnectionOptions,
  ): Promise<MediaSessionLease> {
    return (await getFrigateProvider()).acquireHls(
      api,
      entityId,
      this.frigateHlsKey(entityId, sourceKey, options.lowLatencyHls !== false),
      options,
      sourceKey,
    );
  }
}
