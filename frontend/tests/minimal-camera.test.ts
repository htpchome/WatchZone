import { afterEach, describe, expect, it, vi } from "vitest";

import type { HomeAssistantApi } from "../src/core/home-assistant";
import type {
  ConnectionFactory,
  MediaConnection,
} from "../src/core/media-session-manager";
import type { MinimalCameraModule } from "../src/stage/modules/minimal-camera/minimal-camera";
import "../src/stage/modules/minimal-camera/minimal-camera";
import {
  installTestMediaSessionManager,
  removeTestMediaSessionManager,
  TestMediaSessionManager as MediaSessionManager,
} from "./test-media-session-manager";

describe("minimal camera module", () => {
  afterEach(() => {
    removeTestMediaSessionManager();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("renders live media with no controls or overlays", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const video = document.createElement("video");
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    installTestMediaSessionManager(
      new MediaSessionManager(
        vi.fn<ConnectionFactory>(async () => webRtcConnection(video, stream)),
        vi.fn<ConnectionFactory>(async () => new Promise(() => undefined)),
      ),
    );
    const camera = createCamera();
    camera.api = createApi();
    camera.available = true;
    document.body.append(camera);

    await vi.waitFor(() =>
      expect(camera.shadowRoot?.querySelector(".video-host.webrtc video")).toBe(
        video,
      ),
    );
    expect(
      camera.shadowRoot?.querySelectorAll(
        "button, dialog, slot, .controls, .source-indicator, .interaction-surface",
      ),
    ).toHaveLength(0);
  });

  it("does not connect while the camera runtime is suspended", async () => {
    const factory = vi.fn<ConnectionFactory>(async () =>
      webRtcConnection(document.createElement("video"), {
        getTracks: () => [],
      } as unknown as MediaStream),
    );
    installTestMediaSessionManager(
      new MediaSessionManager(
        factory,
        vi.fn<ConnectionFactory>(async () => new Promise(() => undefined)),
      ),
    );
    const camera = createCamera();
    camera.api = createApi(true);
    camera.available = true;
    document.body.append(camera);
    await camera.updateComplete;
    await Promise.resolve();

    expect(factory).not.toHaveBeenCalled();
    expect(camera.shadowRoot?.querySelectorAll("button, dialog")).toHaveLength(
      0,
    );
  });
});

function createCamera(): MinimalCameraModule {
  const camera = document.createElement(
    "wzc-minimal-camera",
  ) as MinimalCameraModule;
  camera.camera = {
    connection: "home_assistant",
    entityId: "camera.front",
    frigateFallback: "mse",
    lowLatencyHls: true,
    startUnmutedPcTablet: false,
    startUnmutedPhone: false,
    title: "Front",
  };
  return camera;
}

function createApi(suspended = false): HomeAssistantApi {
  return {
    identity: {} as HomeAssistantApi["identity"],
    callWS: vi.fn(),
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(async (callback, message) => {
      if (message.type.endsWith("/camera/runtime/subscribe")) {
        callback({
          available: true,
          entity_id: message.entity_id,
          provider: "frigate",
          resume_at: null,
          supported: true,
          suspended,
        });
      }
      return () => undefined;
    }),
  };
}

function webRtcConnection(
  video: HTMLVideoElement,
  stream: MediaStream,
): MediaConnection {
  video.srcObject = stream;
  return { stream, video, transport: "webrtc", close: vi.fn() };
}
