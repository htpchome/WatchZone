import { describe, expect, it, vi } from "vitest";

import type { FrigateGo2RtcLiveSourceDescriptor } from "../src/api/live-source";
import { MAX_PROVIDER_CACHE_ENTRIES } from "../src/core/constants";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { LiveSourceResolver } from "../src/providers/live-source-resolver";

describe("live source identity", () => {
  it("keeps same-named streams on multiple Frigate instances independent", () => {
    const resolver = new LiveSourceResolver();
    const home: FrigateGo2RtcLiveSourceDescriptor = {
      id: "frigate_go2rtc:entry-home:front",
      type: "frigate_go2rtc",
      frigate_instance_id: "frigate",
      stream_name: "front",
    };
    const workshop: FrigateGo2RtcLiveSourceDescriptor = {
      id: "frigate_go2rtc:entry-workshop:front",
      type: "frigate_go2rtc",
      frigate_instance_id: "myWorkshop",
      stream_name: "front",
    };

    expect(resolver.frigateWebRtcKey("camera.home")).not.toBe(
      resolver.frigateWebRtcKey("camera.workshop"),
    );
    expect(resolver.frigateMseKey(home)).not.toBe(
      resolver.frigateMseKey(workshop),
    );
    expect(resolver.frigateHlsKey("camera.home", undefined)).not.toBe(
      resolver.frigateHlsKey("camera.workshop", undefined),
    );
    expect(resolver.frigateHlsKey("camera.home", undefined)).not.toBe(
      resolver.frigateMseKey(home),
    );
    expect(resolver.frigateHlsKey("camera.home", undefined, true)).not.toBe(
      resolver.frigateHlsKey("camera.home", undefined, false),
    );
    expect(resolver.homeAssistantWebRtcKey("camera.front")).not.toBe(
      resolver.frigateWebRtcKey("camera.front"),
    );
  });

  it("reuses a resolved descriptor across card replacement in one HA document", async () => {
    const identity = {} as HomeAssistantApi["identity"];
    const callWS = vi.fn(async () => ({
      id: "frigate_go2rtc:entry-home:front",
      type: "frigate_go2rtc",
      frigate_instance_id: "frigate",
      stream_name: "front",
    }));
    const api: HomeAssistantApi = {
      identity,
      callWS: callWS as HomeAssistantApi["callWS"],
      resolveUrl: (path) => path,
      subscribeMessage: vi.fn(),
    };
    const first = new LiveSourceResolver();
    const source = await first.resolveFrigate(api, "camera.front");
    const replacement = new LiveSourceResolver();

    expect(replacement.cachedFrigate(api, "camera.front")).toBe(source);
    await expect(replacement.resolveFrigate(api, "camera.front")).resolves.toBe(
      source,
    );
    expect(callWS).toHaveBeenCalledOnce();
  });

  it("keeps automatic and selected streams in separate session identities", async () => {
    const api = {
      identity: {},
      callWS: vi.fn(async (message: { source_key?: string }) => ({
        id: `frigate_go2rtc:entry-home:${message.source_key ?? "front"}`,
        type: "frigate_go2rtc",
        frigate_instance_id: "frigate",
        stream_name: message.source_key ?? "front",
        source_key: message.source_key,
      })),
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const resolver = new LiveSourceResolver();

    const automatic = await resolver.resolveFrigate(api, "camera.front");
    const substream = await resolver.resolveFrigate(
      api,
      "camera.front",
      "front_sub",
    );

    expect(automatic.id).not.toBe(substream.id);
    expect(substream.source_key).toBe("front_sub");
    expect(api.callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/live/source",
      connection: "frigate_go2rtc",
      entity_id: "camera.front",
      source_key: "front_sub",
    });
  });

  it("coalesces concurrent resolution for one source", async () => {
    const api = {
      identity: {},
      callWS: vi.fn(async () => ({
        id: "frigate_go2rtc:entry-home:front",
        type: "frigate_go2rtc",
        frigate_instance_id: "frigate",
        stream_name: "front",
      })),
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const first = new LiveSourceResolver();
    const replacement = new LiveSourceResolver();

    const [left, right] = await Promise.all([
      first.resolveFrigate(api, "camera.front"),
      replacement.resolveFrigate(api, "camera.front"),
    ]);

    expect(left).toBe(right);
    expect(api.callWS).toHaveBeenCalledOnce();
  });

  it("bounds descriptors per Home Assistant connection", async () => {
    const api = {
      identity: {},
      callWS: vi.fn(async (message: { source_key?: string }) => ({
        id: `frigate_go2rtc:entry-home:${message.source_key}`,
        type: "frigate_go2rtc",
        frigate_instance_id: "frigate",
        stream_name: message.source_key,
        source_key: message.source_key,
      })),
      resolveUrl: (path: string) => path,
      subscribeMessage: vi.fn(),
    } as unknown as HomeAssistantApi;
    const resolver = new LiveSourceResolver();

    for (let index = 0; index <= MAX_PROVIDER_CACHE_ENTRIES; index += 1) {
      await resolver.resolveFrigate(
        api,
        "camera.front",
        `front_${String(index)}`,
      );
    }

    expect(
      resolver.cachedFrigate(api, "camera.front", "front_0"),
    ).toBeUndefined();
    expect(
      resolver.cachedFrigate(
        api,
        "camera.front",
        `front_${String(MAX_PROVIDER_CACHE_ENTRIES)}`,
      ),
    ).toBeDefined();
  });
});
