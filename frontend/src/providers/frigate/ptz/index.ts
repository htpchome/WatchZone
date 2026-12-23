import {
  getPtzCapability,
  recallPtzPreset,
  startPtzMotion,
  type PtzCapability,
  type PtzDirection,
} from "../../../api/ptz";
import type {
  HomeAssistantApi,
  HomeAssistantUnsubscribe,
} from "../../../core/home-assistant";
import { MAX_PROVIDER_CACHE_ENTRIES } from "../../../core/constants";
import { LruCache } from "../../../core/lru-cache";

const capabilityCache = new WeakMap<
  HomeAssistantApi["identity"],
  LruCache<string, Promise<PtzCapability>>
>();

/** PTZ operations owned by the explicit Frigate go2rtc connection. */
export class FrigatePtzProvider {
  public capability(
    api: HomeAssistantApi,
    entityId: string,
  ): Promise<PtzCapability> {
    let cameras = capabilityCache.get(api.identity);
    if (!cameras) {
      cameras = new LruCache(MAX_PROVIDER_CACHE_ENTRIES);
      capabilityCache.set(api.identity, cameras);
    }
    const existing = cameras.get(entityId);
    if (existing) return existing;
    const request = getPtzCapability(api, "frigate_go2rtc", entityId).catch(
      (error: unknown) => {
        if (cameras?.peek(entityId) === request) cameras.delete(entityId);
        throw error;
      },
    );
    cameras.set(entityId, request);
    return request;
  }

  public start(
    api: HomeAssistantApi,
    entityId: string,
    direction: PtzDirection,
    onFailure: () => void,
  ): Promise<HomeAssistantUnsubscribe> {
    return startPtzMotion(
      api,
      "frigate_go2rtc",
      entityId,
      direction,
      onFailure,
    );
  }

  public recallPreset(
    api: HomeAssistantApi,
    entityId: string,
    preset: string,
  ): Promise<void> {
    return recallPtzPreset(api, "frigate_go2rtc", entityId, preset);
  }
}
