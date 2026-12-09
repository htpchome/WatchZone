import type { ReactiveController, ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  HomeAssistantApi,
  HomeAssistantConnection,
  HomeAssistantConnectionEvent,
  HomeAssistantConnectionEventListener,
  HomeAssistantMessage,
} from "../src/core/home-assistant";
import type { CameraRuntimeSnapshot } from "../src/api/camera-runtime";
import { CameraRuntimeController } from "../src/stage/camera-presentation/runtime.controller";
import { CAMERA_RUNTIME_RESUBSCRIBE_DELAYS_MS } from "../src/stage/modules/camera/constants";

class TestHost implements ReactiveControllerHost {
  public readonly requestUpdate = vi.fn<() => void>();
  public readonly updateComplete = Promise.resolve(true);

  public addController(controller: ReactiveController): void {
    void controller;
  }

  public removeController(controller: ReactiveController): void {
    void controller;
  }
}

class TestConnection implements HomeAssistantConnection {
  public connected = true;
  public subscriptions = 0;
  public resubscribeOptions: Array<boolean | undefined> = [];
  public subscriptionFailures = 0;
  private readonly _listeners = new Map<
    HomeAssistantConnectionEvent,
    Set<HomeAssistantConnectionEventListener>
  >();

  public addEventListener(
    event: HomeAssistantConnectionEvent,
    listener: HomeAssistantConnectionEventListener,
  ): void {
    const listeners = this._listeners.get(event) ?? new Set();
    listeners.add(listener);
    this._listeners.set(event, listeners);
  }

  public removeEventListener(
    event: HomeAssistantConnectionEvent,
    listener: HomeAssistantConnectionEventListener,
  ): void {
    this._listeners.get(event)?.delete(listener);
  }

  public async subscribeMessage<T>(
    callback: (message: T) => void,
    message: HomeAssistantMessage,
    options?: { readonly resubscribe?: boolean },
  ): Promise<() => void> {
    this.subscriptions += 1;
    this.resubscribeOptions.push(options?.resubscribe);
    if (this.subscriptionFailures > 0) {
      this.subscriptionFailures -= 1;
      throw new Error("Command not registered yet");
    }
    callback({
      available: true,
      entity_id: message.entity_id,
      provider: "frigate",
      resume_at: null,
      supported: true,
      suspended: false,
    } as T);
    return () => undefined;
  }

  public emit(event: HomeAssistantConnectionEvent): void {
    for (const listener of this._listeners.get(event) ?? []) {
      listener(this);
    }
  }
}

describe("CameraRuntimeController", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("preserves capability state and resubscribes after HA reconnects", async () => {
    const host = new TestHost();
    const connection = new TestConnection();
    const api: HomeAssistantApi = {
      identity: connection,
      callWS: async <T>() => undefined as T,
      resolveUrl: (path) => path,
      subscribeMessage: (callback, message, options) =>
        connection.subscribeMessage(callback, message, options),
    };
    const controller = new CameraRuntimeController(host);
    controller.hostConnected();
    controller.configure(api, "camera.front");
    await Promise.resolve();

    expect(controller.snapshot?.supported).toBe(true);
    expect(connection.subscriptions).toBe(1);
    expect(connection.resubscribeOptions).toEqual([false]);

    connection.connected = false;
    connection.emit("disconnected");
    expect(controller.snapshot?.supported).toBe(true);

    connection.connected = true;
    connection.emit("ready");
    await Promise.resolve();

    expect(connection.subscriptions).toBe(2);
    expect(connection.resubscribeOptions).toEqual([false, false]);
    expect(controller.snapshot?.supported).toBe(true);
  });

  it("preserves capability state and retries a registration race after HA restarts", async () => {
    vi.useFakeTimers();
    const host = new TestHost();
    const connection = new TestConnection();
    const api: HomeAssistantApi = {
      identity: connection,
      callWS: async <T>() => undefined as T,
      resolveUrl: (path) => path,
      subscribeMessage: (callback, message, options) =>
        connection.subscribeMessage(callback, message, options),
    };
    const controller = new CameraRuntimeController(host);
    controller.hostConnected();
    controller.configure(api, "camera.front");
    await Promise.resolve();

    expect(controller.snapshot?.supported).toBe(true);
    connection.emit("disconnected");
    connection.subscriptionFailures = 1;
    connection.emit("ready");
    await Promise.resolve();

    expect(connection.subscriptions).toBe(2);
    expect(controller.snapshot?.supported).toBe(true);

    await vi.advanceTimersByTimeAsync(CAMERA_RUNTIME_RESUBSCRIBE_DELAYS_MS[0]);

    expect(connection.subscriptions).toBe(3);
    expect(controller.snapshot?.supported).toBe(true);
    expect(connection.resubscribeOptions).toEqual([false, false, false]);
  });

  it("clears a pending command when the HA connection is interrupted", async () => {
    const host = new TestHost();
    const connection = new TestConnection();
    let resolveCommand: ((snapshot: CameraRuntimeSnapshot) => void) | undefined;
    const api: HomeAssistantApi = {
      identity: connection,
      callWS: <T>() =>
        new Promise<T>((resolve) => {
          resolveCommand = resolve as (snapshot: CameraRuntimeSnapshot) => void;
        }),
      resolveUrl: (path) => path,
      subscribeMessage: (callback, message, options) =>
        connection.subscribeMessage(callback, message, options),
    };
    const controller = new CameraRuntimeController(host);
    controller.hostConnected();
    controller.configure(api, "camera.front");
    await Promise.resolve();

    const command = controller.setSuspended(true);
    expect(controller.pending).toBe(true);
    connection.emit("disconnected");
    expect(controller.pending).toBe(false);
    resolveCommand?.({
      available: true,
      entity_id: "camera.front",
      provider: "frigate",
      resume_at: null,
      supported: true,
      suspended: true,
    });
    await command;

    expect(controller.pending).toBe(false);
    expect(controller.snapshot?.suspended).toBe(false);
  });
});

function recordingHarness(observedRecording = false) {
  const connection = new TestConnection();
  const snapshot = (
    entityId: string,
    recording: boolean,
  ): CameraRuntimeSnapshot => ({
    available: true,
    entity_id: entityId,
    provider: "example",
    supported: false,
    suspended: false,
    resume_at: null,
    recording,
    recording_supported: true,
    recording_available: true,
  });
  const callWS = vi.fn(
    async (message: HomeAssistantMessage): Promise<CameraRuntimeSnapshot> => ({
      ...snapshot(message.entity_id as string, message.recording === true),
      ...(message.recording === true ? { recording_id: "owned-event" } : {}),
    }),
  );
  const api: HomeAssistantApi = {
    identity: connection,
    callWS: callWS as HomeAssistantApi["callWS"],
    resolveUrl: (path) => path,
    subscribeMessage: async (callback, message) => {
      callback({
        ...snapshot(message.entity_id as string, observedRecording),
        // A status snapshot never grants recording lifecycle ownership.
        recording_id: "observed-event",
      } as Parameters<typeof callback>[0]);
      return () => undefined;
    },
  };
  const cleanupError = vi.fn();
  const controller = new CameraRuntimeController(new TestHost(), cleanupError);
  controller.hostConnected();
  controller.configure(api, "camera.front");
  return { api, callWS, cleanupError, connection, controller, snapshot };
}

const nextMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe("on-demand recording lifecycle", () => {
  it("releases the exact app-created event when changing cameras", async () => {
    const { api, callWS, controller } = recordingHarness();
    await controller.setRecording(true);
    controller.configure(api, "camera.back");
    await nextMicrotasks();
    expect(callWS.mock.calls.map(([message]) => message)).toEqual([
      {
        type: "camera_optics/camera/recording/set",
        entity_id: "camera.front",
        recording: true,
      },
      {
        type: "camera_optics/camera/recording/set",
        entity_id: "camera.front",
        recording: false,
        recording_id: "owned-event",
      },
    ]);
    expect(controller.snapshot?.entity_id).toBe("camera.back");
    expect(controller.recordingPending).toBe(false);
    controller.hostDisconnected();
  });

  it("never stops a recording merely observed from Frigate or another card", async () => {
    const { api, callWS, controller } = recordingHarness(true);
    expect(controller.snapshot?.recording).toBe(true);
    controller.configure(api, "camera.back");
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).not.toHaveBeenCalled();
  });

  it("does not claim an existing event returned by an idempotent start", async () => {
    const { api, callWS, controller, snapshot } = recordingHarness();
    callWS.mockResolvedValueOnce(snapshot("camera.front", true));
    await controller.setRecording(true);
    controller.configure(api, "camera.back");
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
    controller.hostDisconnected();
  });

  it("preserves app capture through synchronous reparenting but stops after true disconnection", async () => {
    const { callWS, controller } = recordingHarness();
    await controller.setRecording(true);
    controller.hostDisconnected();
    controller.hostConnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/camera/recording/set",
      entity_id: "camera.front",
      recording: false,
      recording_id: "owned-event",
    });
  });

  it.each(["camera change", "disconnect"])(
    "releases a late start after %s without touching new camera state",
    async (release) => {
      const { api, callWS, controller, snapshot } = recordingHarness();
      let resolveStart!: (value: CameraRuntimeSnapshot) => void;
      callWS.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStart = resolve;
          }),
      );
      const command = controller.setRecording(true);
      expect(controller.recordingPending).toBe(true);
      await controller.setRecording(true);
      expect(callWS).toHaveBeenCalledTimes(1);
      if (release === "camera change") controller.configure(api, "camera.back");
      else controller.hostDisconnected();
      await nextMicrotasks();
      resolveStart({
        ...snapshot("camera.front", true),
        recording_id: "late-event",
      });
      await command;
      await nextMicrotasks();
      expect(callWS).toHaveBeenLastCalledWith({
        type: "camera_optics/camera/recording/set",
        entity_id: "camera.front",
        recording: false,
        recording_id: "late-event",
      });
      expect(controller.snapshot?.recording).not.toBe(true);
      expect(controller.recordingPending).toBe(false);
      controller.hostDisconnected();
    },
  );

  it("keeps a start pending across runtime resubscription without sending it twice", async () => {
    const { callWS, connection, controller, snapshot } = recordingHarness();
    let resolveStart!: (value: CameraRuntimeSnapshot) => void;
    callWS.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );
    const command = controller.setRecording(true);
    connection.emit("ready");
    expect(controller.recordingPending).toBe(true);
    await controller.setRecording(true);
    expect(callWS).toHaveBeenCalledTimes(1);
    resolveStart({
      ...snapshot("camera.front", true),
      recording_id: "owned-event",
    });
    await command;
    expect(controller.recordingPending).toBe(false);
    controller.hostDisconnected();
    await nextMicrotasks();
  });

  it("reports failed automatic cleanup once without unhandled rejections or retry loops", async () => {
    const { api, callWS, cleanupError, controller } = recordingHarness();
    await controller.setRecording(true);
    const error = new Error("Frigate unavailable");
    callWS.mockRejectedValueOnce(error);
    controller.configure(api, "camera.back");
    await nextMicrotasks();
    expect(cleanupError).toHaveBeenCalledOnce();
    expect(cleanupError).toHaveBeenCalledWith(error);
    expect(callWS).toHaveBeenCalledTimes(2);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it("explicit stop still controls native recording without claiming its lifecycle", async () => {
    const { callWS, controller } = recordingHarness(true);
    await controller.setRecording(false);
    expect(callWS).toHaveBeenLastCalledWith({
      type: "camera_optics/camera/recording/set",
      entity_id: "camera.front",
      recording: false,
    });
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
  });
});
