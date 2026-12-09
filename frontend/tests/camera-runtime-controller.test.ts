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
  const serverState = new Map([["camera.front", observedRecording]]);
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
    async (message: HomeAssistantMessage): Promise<CameraRuntimeSnapshot> => {
      const entityId = message.entity_id as string;
      serverState.set(entityId, message.recording === true);
      return snapshot(entityId, message.recording === true);
    },
  );
  const api: HomeAssistantApi = {
    identity: connection,
    callWS: callWS as HomeAssistantApi["callWS"],
    resolveUrl: (path) => path,
    subscribeMessage: async (callback, message) => {
      const entityId = message.entity_id as string;
      callback(
        snapshot(entityId, serverState.get(entityId) === true) as Parameters<
          typeof callback
        >[0],
      );
      return () => undefined;
    },
  };
  const controller = new CameraRuntimeController(new TestHost());
  controller.hostConnected();
  controller.configure(api, "camera.front");
  return { api, callWS, connection, controller, snapshot, serverState };
}

const nextMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe("on-demand recording lifecycle", () => {
  it("preserves recording across camera changes and stops it only on explicit request", async () => {
    const { api, callWS, controller } = recordingHarness();
    await controller.setRecording(true);
    controller.configure(api, "camera.back");
    expect(controller.snapshot?.recording).toBe(false);
    controller.configure(api, "camera.front");
    expect(controller.snapshot?.recording).toBe(true);
    expect(callWS).toHaveBeenCalledTimes(1);
    await controller.setRecording(false);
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
      },
    ]);
    expect(controller.snapshot?.recording).toBe(false);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it("never stops native recording observed from Frigate or another card", async () => {
    const { api, callWS, controller } = recordingHarness(true);
    expect(controller.snapshot?.recording).toBe(true);
    controller.configure(api, "camera.back");
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).not.toHaveBeenCalled();
  });

  it("preserves app recording across reparenting and true disconnection", async () => {
    const { callWS, controller } = recordingHarness();
    await controller.setRecording(true);
    controller.hostDisconnected();
    controller.hostConnected();
    await nextMicrotasks();
    expect(controller.snapshot?.recording).toBe(true);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it.each(["camera change", "disconnect"])(
    "keeps a late start after %s without mutating stale presentation state",
    async (navigation) => {
      const { api, callWS, controller, snapshot, serverState } =
        recordingHarness();
      let resolveStart!: (value: CameraRuntimeSnapshot) => void;
      callWS.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveStart = resolve;
          }),
      );
      const command = controller.setRecording(true);
      expect(controller.recordingPending).toBe(true);
      expect(controller.snapshot?.recording).toBe(false);
      await controller.setRecording(true);
      expect(callWS).toHaveBeenCalledTimes(1);
      if (navigation === "camera change")
        controller.configure(api, "camera.back");
      else controller.hostDisconnected();
      serverState.set("camera.front", true);
      resolveStart(snapshot("camera.front", true));
      await command;
      await nextMicrotasks();
      expect(callWS).toHaveBeenCalledTimes(1);
      expect(controller.snapshot?.recording).toBe(false);
      expect(controller.recordingPending).toBe(false);
      if (navigation === "camera change")
        controller.configure(api, "camera.front");
      else controller.hostConnected();
      expect(controller.snapshot?.recording).toBe(true);
      controller.hostDisconnected();
    },
  );

  it("keeps a command pending across WebSocket reconnect without resending it", async () => {
    const { callWS, connection, controller, snapshot, serverState } =
      recordingHarness();
    let resolveStart!: (value: CameraRuntimeSnapshot) => void;
    callWS.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStart = resolve;
        }),
    );
    const command = controller.setRecording(true);
    connection.emit("disconnected");
    connection.emit("ready");
    expect(controller.recordingPending).toBe(true);
    await controller.setRecording(true);
    expect(callWS).toHaveBeenCalledTimes(1);
    serverState.set("camera.front", true);
    resolveStart(snapshot("camera.front", true));
    await command;
    expect(controller.recordingPending).toBe(false);
    connection.emit("ready");
    expect(controller.snapshot?.recording).toBe(true);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("does not hide command failures or retry start automatically", async () => {
    const { callWS, controller } = recordingHarness();
    callWS.mockRejectedValueOnce(new Error("Frigate unavailable"));
    await expect(controller.setRecording(true)).rejects.toThrow(
      "Frigate unavailable",
    );
    expect(controller.recordingPending).toBe(false);
    expect(controller.snapshot?.recording).toBe(false);
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it("explicit Stop of a server recording never sends Start", async () => {
    const { callWS, controller } = recordingHarness(true);
    await controller.setRecording(false);
    expect(callWS).toHaveBeenCalledExactlyOnceWith({
      type: "camera_optics/camera/recording/set",
      entity_id: "camera.front",
      recording: false,
    });
    controller.hostDisconnected();
    await nextMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(1);
  });
});
