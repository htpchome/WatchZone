import { afterEach, describe, expect, it, vi } from "vitest";

import { CameraSessionContext } from "../src/stage/camera-session-context";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { englishLocalize } from "../src/core/localization";
import { getPersistentTalkSession } from "../src/features/persistent-talk";
import type { TwoWayTalkComponent } from "../src/stage/components/two-way-talk/two-way-talk";
import type { TwoWayTalkControls } from "../src/ui/two-way-talk/controls";
import "../src/stage/components/two-way-talk/two-way-talk";

describe("two-way-talk component", () => {
  afterEach(() => {
    getPersistentTalkSession().dismiss();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it("occupies its control position while capability discovery is pending", async () => {
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = api(pendingCallWS);
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    element.presentation = "standard";
    document.body.append(element);
    context.publish({}, cameraSession(true));

    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector<HTMLButtonElement>(
          "button[data-talk-action=connect]",
        ),
      ).not.toBeNull(),
    );
    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector<HTMLButtonElement>(
          "button[data-talk-action=connect]",
        )?.disabled,
      ).toBe(true),
    );
  });

  it("renders a retained active session without waiting for capability discovery", async () => {
    const pendingApi = api(pendingCallWS);
    const manager = getPersistentTalkSession() as unknown as {
      _connection?: {
        close(): void;
        localStream: MediaStream;
        setMicrophoneMuted(muted: boolean): void;
      };
      _publish(): void;
      _target?: {
        api: HomeAssistantApi;
        connection: "home_assistant";
        entityId: string;
        label: string;
        localize: typeof englishLocalize;
        returnPath: string;
      };
    };
    manager._target = {
      api: pendingApi,
      connection: "home_assistant",
      entityId: "camera.front",
      label: "Front",
      localize: englishLocalize,
      returnPath: "/lovelace/home",
    };
    manager._connection = {
      close: vi.fn(),
      localStream: {} as MediaStream,
      setMicrophoneMuted: vi.fn(),
    };
    manager._publish();
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = pendingApi;
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    element.presentation = "standard";
    document.body.append(element);
    context.publish({}, cameraSession(true));

    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector(
          'button[data-talk-action="stop"]',
        ),
      ).not.toBeNull(),
    );
    const connection = manager._connection;
    element.presentation = "overlay";
    context.publish({}, { ...cameraSession(true), recordedPlayback: true });
    await element.updateComplete;
    expect(controls(element)).toBeUndefined();
    expect(manager._connection).toBe(connection);
    expect(connection?.close).not.toHaveBeenCalled();
    element.presentation = "standard";
    await element.updateComplete;
    expect(controls(element)).not.toBeNull();
    expect(manager._connection).toBe(connection);
  });

  it("uses the active-camera context without repeating capability requests", async () => {
    const callWS = vi.fn().mockResolvedValue({ supported: true });
    const context = new CameraSessionContext();
    const owner = {};
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = api(callWS);
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    element.presentation = "overlay";
    document.body.append(element);
    context.publish(owner, cameraSession(true));

    await vi.waitFor(
      () =>
        expect(
          element.shadowRoot?.querySelector(".inactive-control.visible"),
        ).not.toBeNull(),
      { timeout: 5_000 },
    );
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledOnce(), {
      timeout: 5_000,
    });
    context.publish(owner, cameraSession(false));
    await element.updateComplete;

    expect(callWS).toHaveBeenCalledOnce();
    expect(
      element.shadowRoot?.querySelector(".inactive-control.visible"),
    ).toBeNull();
    expect(
      element.shadowRoot?.querySelector(".inactive-control"),
    ).not.toBeNull();

    element.presentation = "standard";
    await element.updateComplete;
    expect(
      element.shadowRoot?.querySelector(".inactive-control.visible"),
    ).not.toBeNull();
  });

  it("holds the shared overlay while the inactive microphone is hovered", async () => {
    const callWS = vi.fn().mockResolvedValue({ supported: true });
    const context = new CameraSessionContext();
    const release = vi.fn();
    const session = cameraSession(true);
    session.holdOverlay.mockReturnValue(release);
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = api(callWS);
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    element.presentation = "overlay";
    document.body.append(element);
    context.publish({}, session);

    await vi.waitFor(
      () =>
        expect(
          element.shadowRoot?.querySelector(".inactive-control.visible"),
        ).not.toBeNull(),
      { timeout: 5_000 },
    );
    const control = element.shadowRoot?.querySelector(
      ".inactive-control",
    ) as HTMLElement;
    control.dispatchEvent(new Event("pointerenter"));
    expect(session.holdOverlay).toHaveBeenCalledOnce();
    expect(session.revealOverlay).toHaveBeenCalledOnce();
    control.dispatchEvent(new Event("pointerleave"));
    expect(release).toHaveBeenCalledOnce();
  });

  it("marks the active center microphone with the fixed muted-warning state", async () => {
    const callWS = vi.fn().mockResolvedValue({ supported: true });
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = api(callWS);
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    element.presentation = "standard";
    document.body.append(element);
    context.publish({}, cameraSession(false));
    await vi.waitFor(() =>
      expect(
        element.shadowRoot?.querySelector(".inactive-control.visible"),
      ).not.toBeNull(),
    );

    const setMicrophoneMuted = vi.fn();
    const manager = getPersistentTalkSession() as unknown as {
      _connection?: {
        close(): void;
        localStream: MediaStream;
        setMicrophoneMuted(muted: boolean): void;
      };
      _publish(): void;
      _syncIncomingAudio(): void;
      _target?: {
        api: HomeAssistantApi;
        connection: "home_assistant";
        entityId: string;
        label: string;
        localize: typeof englishLocalize;
        returnPath: string;
      };
    };
    manager._target = {
      api: element.api as HomeAssistantApi,
      connection: "home_assistant",
      entityId: "camera.front",
      label: "Front",
      localize: englishLocalize,
      returnPath: "/lovelace/home",
    };
    manager._connection = {
      close: vi.fn(),
      localStream: {} as MediaStream,
      setMicrophoneMuted,
    };
    manager._syncIncomingAudio();
    manager._publish();
    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector(
          ".talk-button.center:not(.muted)",
        ),
      ).not.toBeNull(),
    );

    expect(
      controls(element)?.shadowRoot?.querySelector(
        ".talk-button.center:not(.muted)",
      ),
    ).not.toBeNull();
    getPersistentTalkSession().toggleMicrophoneMute();
    await element.updateComplete;

    expect(setMicrophoneMuted).toHaveBeenCalledWith(true);
    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector(
          ".talk-button.center.muted",
        ),
      ).not.toBeNull(),
    );
  });

  it("owns a visible touch press without dismissing the live overlay", async () => {
    const callWS = vi.fn().mockResolvedValue({ supported: true });
    const context = new CameraSessionContext();
    const element = document.createElement(
      "wzc-two-way-talk",
    ) as TwoWayTalkComponent;
    element.api = api(callWS);
    element.cameraSession = context;
    element.cameras = [
      { connection: "home_assistant" as const, entityId: "camera.front" },
    ];
    document.body.append(element);
    context.publish({}, cameraSession(true));

    await vi.waitFor(() =>
      expect(
        controls(element)?.shadowRoot?.querySelector(
          "button[data-talk-action=connect]",
        ),
      ).not.toBeNull(),
    );
    const start = vi.fn();
    (
      element as unknown as {
        _session: { start(): Promise<void> };
      }
    )._session.start = start;
    const button = controls(
      element,
    )?.shadowRoot?.querySelector<HTMLButtonElement>(
      "button[data-talk-action=connect]",
    );
    expect(button).toBeDefined();
    if (!button) return;
    Object.assign(button, {
      hasPointerCapture: vi.fn(() => false),
      releasePointerCapture: vi.fn(),
      setPointerCapture: vi.fn(),
    });
    const outsidePointer = vi.fn();
    document.addEventListener("pointerdown", outsidePointer);

    button.dispatchEvent(touchPointerEvent("pointerdown", 1));
    button.dispatchEvent(touchPointerEvent("pointerup", 1));

    document.removeEventListener("pointerdown", outsidePointer);
    expect(outsidePointer).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledOnce();
  });
});

function controls(
  element: TwoWayTalkComponent,
): TwoWayTalkControls | undefined {
  return (
    element.shadowRoot?.querySelector<TwoWayTalkControls>(
      "wzc-two-way-talk-controls",
    ) ?? undefined
  );
}

function touchPointerEvent(type: string, pointerId: number): PointerEvent {
  const event = new Event(type, {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  Object.defineProperties(event, {
    button: { value: 0 },
    isPrimary: { value: true },
    pointerId: { value: pointerId },
    pointerType: { value: "touch" },
  });
  return event as PointerEvent;
}

function cameraSession(overlayVisible: boolean) {
  return {
    available: true,
    connection: "home_assistant" as const,
    entityId: "camera.front",
    muted: true,
    overlayVisible,
    holdOverlay: vi.fn(() => vi.fn()),
    revealOverlay: vi.fn(),
    setMuted: vi.fn(),
    setTalkAudioActive: vi.fn(),
  };
}

function api(callWS: HomeAssistantApi["callWS"]): HomeAssistantApi {
  return {
    identity: { subscribeMessage: vi.fn() },
    callWS,
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(),
  };
}

function pendingCallWS<T>(): Promise<T> {
  return new Promise(() => undefined);
}
