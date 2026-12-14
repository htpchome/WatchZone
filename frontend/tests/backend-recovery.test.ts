import { afterEach, describe, expect, it, vi } from "vitest";
import { BackendAvailabilityManager } from "../src/features/backend-recovery";
import type {
  HomeAssistantApi,
  HomeAssistantConnectionEventListener,
  HomeAssistantMessage,
} from "../src/core/home-assistant";

function setup() {
  let ready = false;
  const events = new Map<string, HomeAssistantConnectionEventListener>();
  const status = vi.fn(async () => ({
    state: ready ? "ready" : "unavailable",
    backend_version: "test",
    saved_settings_version: 2,
    supported_settings_version: 2,
  }));
  const callWS = vi.fn(async <T>(message: HomeAssistantMessage): Promise<T> => {
    if (message.type === "camera_optics/bootstrap/status")
      return (await status()) as T;
    if (!ready) throw { code: "unknown_command" };
    return { items: ["recovered"] } as T;
  });
  const api: HomeAssistantApi = {
    identity: {
      connected: true,
      subscribeMessage: vi.fn(),
      addEventListener: (event, listener) => {
        events.set(event, listener);
      },
      removeEventListener: (event) => {
        events.delete(event);
      },
    },
    callWS: <T>(message: HomeAssistantMessage) => callWS(message) as Promise<T>,
    resolveUrl: (path) => path,
    subscribeMessage: vi.fn(async () => {
      if (!ready) throw { code: "unknown_command" };
      return () => undefined;
    }),
  };
  const manager = new BackendAvailabilityManager();
  const listener = vi.fn();
  const close = manager.subscribe(api, listener);
  const guard = manager.guard(api);
  return {
    api,
    manager,
    guard,
    status,
    callWS,
    close,
    listener,
    events,
    ready: () => {
      ready = true;
    },
  };
}

describe("shared backend startup recovery", () => {
  afterEach(() => vi.useRealTimers());
  it("resumes pending reads and subscriptions after a late backend startup without changing transport identity", async () => {
    const fixture = setup();
    const request = fixture.guard.callWS({
      type: "camera_optics/reviews/list",
    });
    await vi.waitFor(() => expect(fixture.status).toHaveBeenCalledOnce());
    expect(fixture.manager.snapshot(fixture.api)?.kind).toBe("starting");
    const second = fixture.guard.callWS({
      type: "camera_optics/reviews/index",
    });
    const subscription = fixture.guard.subscribeMessage(() => undefined, {
      type: "camera_optics/activity/subscribe",
    });
    fixture.ready();
    await fixture.manager.retry(fixture.api);
    await expect(request).resolves.toEqual({ items: ["recovered"] });
    await expect(second).resolves.toEqual({ items: ["recovered"] });
    await expect(subscription).resolves.toBeTypeOf("function");
    expect(fixture.manager.snapshot(fixture.api)).toBeUndefined();
    expect(fixture.guard.identity).toBe(fixture.api.identity);
    expect(
      fixture.callWS.mock.calls.filter(([message]) =>
        message.type.endsWith("/reviews/list"),
      ),
    ).toHaveLength(2);
    expect(fixture.events.size).toBe(0);
    fixture.close();
  });
  it("cancels shared polling only after the last card leaves and retries on return", async () => {
    const fixture = setup();
    const secondClose = fixture.manager.subscribe(fixture.api, () => undefined);
    const request = fixture.guard.callWS({
      type: "camera_optics/reviews/list",
    });
    const rejected = expect(request).rejects.toMatchObject({
      code: "unknown_command",
    });
    await vi.waitFor(() => expect(fixture.status).toHaveBeenCalledOnce());
    fixture.close();
    expect(fixture.events.size).toBe(2);
    secondClose();
    await rejected;
    expect(fixture.events.size).toBe(0);
    fixture.ready();
    const close = fixture.manager.subscribe(fixture.api, () => undefined);
    await vi.waitFor(() =>
      expect(fixture.manager.snapshot(fixture.api)).toBeUndefined(),
    );
    close();
  });
  it("has a bounded retry budget and recovers on HA ready after that budget is exhausted", async () => {
    const fixture = setup();
    const request = fixture.guard.callWS({
      type: "camera_optics/reviews/list",
    });
    const rejected = expect(request).rejects.toMatchObject({
      code: "unknown_command",
    });
    await vi.waitFor(() => expect(fixture.status).toHaveBeenCalledOnce());
    vi.useFakeTimers();
    // Replace the already-scheduled real timer with a manual probe, then own its backoff.
    const recovery = fixture.manager.retry(fixture.api);
    await vi.advanceTimersByTimeAsync(61_000);
    await recovery;
    await rejected;
    expect(fixture.manager.snapshot(fixture.api)?.kind).toBe("load_failed");
    const checks = fixture.status.mock.calls.length;
    await vi.advanceTimersByTimeAsync(300_000);
    expect(fixture.status).toHaveBeenCalledTimes(checks);
    fixture.ready();
    fixture.events.get("ready")?.(fixture.api.identity);
    await vi.advanceTimersByTimeAsync(0);
    expect(fixture.manager.snapshot(fixture.api)).toBeUndefined();
    fixture.close();
  });
});
