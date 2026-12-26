import { describe, expect, it, vi } from "vitest";

import { subscribeWebRtcOffer } from "../src/api/live-signaling";
import type { HomeAssistantApi } from "../src/core/home-assistant";

describe("WebRTC signaling subscription cleanup", () => {
  it("accepts an unsubscribe after the backend retires the subscription", async () => {
    const backendUnsubscribe = vi.fn().mockRejectedValue({ code: "not_found" });
    const subscribeMessage = vi.fn().mockResolvedValue(backendUnsubscribe);
    const api = { subscribeMessage } as unknown as HomeAssistantApi;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const unsubscribe = await subscribeWebRtcOffer(api, vi.fn(), {
        type: "camera_optics/live/webrtc/offer",
      });
      unsubscribe();
      await Promise.resolve();

      expect(backendUnsubscribe).toHaveBeenCalledOnce();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});
