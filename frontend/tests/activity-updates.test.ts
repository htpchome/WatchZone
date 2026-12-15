import { describe, expect, it, vi } from "vitest";

import {
  subscribeActivityUpdates,
  type ActivityUpdateNotification,
} from "../src/api/activity-updates";
import type { HomeAssistantApi } from "../src/core/home-assistant";

describe("activity updates", () => {
  it("subscribes only through CameraOptics's normalized backend boundary", async () => {
    const unsubscribe = vi.fn();
    const subscribeMessage = vi.fn().mockResolvedValue(unsubscribe);
    const api = { subscribeMessage } as unknown as HomeAssistantApi;
    const callback = vi.fn<(update: ActivityUpdateNotification) => void>();

    const release = await subscribeActivityUpdates(
      api,
      "camera.driveway",
      "reviews",
      callback,
    );

    expect(subscribeMessage).toHaveBeenCalledWith(
      expect.any(Function),
      {
        type: "camera_optics/activity/subscribe",
        entity_id: "camera.driveway",
        kind: "reviews",
      },
      { resubscribe: true },
    );
    release();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it("shares a camera's backend subscription across consumers and releases it after the last one", async () => {
    const unsubscribe = vi.fn();
    const subscribeMessage = vi.fn().mockResolvedValue(unsubscribe);
    const identity = {};
    const api = { identity, subscribeMessage } as unknown as HomeAssistantApi;
    const first = vi.fn();
    const second = vi.fn();
    const [releaseFirst, releaseSecond] = await Promise.all([
      subscribeActivityUpdates(api, "camera.front", "reviews", first),
      subscribeActivityUpdates({ ...api }, "camera.front", "reviews", second),
    ]);
    expect(subscribeMessage).toHaveBeenCalledOnce();
    const notify = subscribeMessage.mock.calls[0]![0] as (
      update: ActivityUpdateNotification,
    ) => void;
    const update: ActivityUpdateNotification = {
      cameraName: "front",
      topic: "reviews",
      phase: "new",
    };
    notify(update);
    expect(first).toHaveBeenCalledWith(update);
    expect(second).toHaveBeenCalledWith(update);
    releaseFirst();
    releaseFirst();
    expect(unsubscribe).not.toHaveBeenCalled();
    notify(update);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
    releaseSecond();
    expect(unsubscribe).toHaveBeenCalledOnce();
    const releaseAgain = await subscribeActivityUpdates(
      api,
      "camera.front",
      "reviews",
      first,
    );
    expect(subscribeMessage).toHaveBeenCalledTimes(2);
    releaseAgain();
  });

  it("retries a failed shared subscription without retaining a rejected stream", async () => {
    const subscribeMessage = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(vi.fn());
    const api = {
      identity: {},
      subscribeMessage,
    } as unknown as HomeAssistantApi;
    const results = await Promise.allSettled([
      subscribeActivityUpdates(api, "camera.front", "reviews", vi.fn()),
      subscribeActivityUpdates(api, "camera.front", "reviews", vi.fn()),
    ]);
    expect(results.map(({ status }) => status)).toEqual([
      "rejected",
      "rejected",
    ]);
    expect(subscribeMessage).toHaveBeenCalledOnce();
    const release = await subscribeActivityUpdates(
      api,
      "camera.front",
      "reviews",
      vi.fn(),
    );
    expect(subscribeMessage).toHaveBeenCalledTimes(2);
    release();
  });
});
