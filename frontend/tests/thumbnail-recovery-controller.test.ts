import type { ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThumbnailRecoveryController } from "../src/ui/activity-list/thumbnail-recovery.controller";

function setup() {
  vi.useFakeTimers();
  let serial = 0;
  const create = vi.fn(() => `blob:thumbnail-${++serial}`);
  const revoke = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
  const decode = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal(
    "Image",
    class {
      public src = "";
      public naturalWidth = 160;
      public naturalHeight = 90;
      public decode = decode;
      public removeAttribute() {
        this.src = "";
      }
    },
  );
  const host: ReactiveControllerHost = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const controller = new ThumbnailRecoveryController(host);
  controller.hostConnected();
  return { controller, create, revoke, decode, host };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("failed thumbnail recovery", () => {
  it("accepts a new bounded recovery attempt when newer provider metadata arrives", async () => {
    const { controller } = setup();
    const fetch = vi.fn().mockRejectedValue(new Error("not ready"));
    vi.stubGlobal("fetch", fetch);
    controller.failed("review", "/review.webp");
    await vi.advanceTimersByTimeAsync(200_000);
    expect(fetch).toHaveBeenCalledTimes(5);
    fetch.mockResolvedValue(new Response("complete image"));
    controller.refresh("review", "/review.webp");
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(6);
    expect(controller.url("review")).toBe("blob:thumbnail-1");
    controller.hostDisconnected();
  });

  it("bypasses cached failures, rejects bad decodes and retains only a valid replacement", async () => {
    const { controller, decode, revoke, host } = setup();
    const source = "/review.webp?authSig=unaltered&v=active";
    const fetch = vi.fn().mockImplementation(async () => new Response("image"));
    vi.stubGlobal("fetch", fetch);
    decode.mockRejectedValueOnce(new Error("corrupt image"));
    controller.failed("review", source);
    controller.failed("review", source);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(controller.url("review")).toBeUndefined();
    expect(revoke).toHaveBeenCalledWith("blob:thumbnail-1");
    await vi.advanceTimersByTimeAsync(3000);
    expect(controller.url("review")).toBe("blob:thumbnail-2");
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url, options] of fetch.mock.calls) {
      expect(url).toBe(source);
      expect(options.cache).toBe("reload");
    }
    expect(host.requestUpdate).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(200_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.retain(new Set());
    expect(revoke).toHaveBeenCalledWith("blob:thumbnail-2");
    expect(controller.url("review")).toBeUndefined();
    controller.hostDisconnected();
  });

  it("exhausts one bounded budget instead of restarting for repeated metadata failures", async () => {
    const { controller } = setup();
    const fetch = vi.fn().mockRejectedValue(new Error("not ready"));
    vi.stubGlobal("fetch", fetch);
    controller.failed("review", "/review.webp");
    await vi.advanceTimersByTimeAsync(200_000);
    expect(fetch).toHaveBeenCalledTimes(5);
    controller.failed("review", "/review.webp");
    await vi.advanceTimersByTimeAsync(200_000);
    expect(fetch).toHaveBeenCalledTimes(5);
    controller.hostDisconnected();
  });

  it("limits concurrent failures and cancels queued work on disconnection", async () => {
    const { controller } = setup();
    const fetch = vi.fn().mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        }),
    );
    vi.stubGlobal("fetch", fetch);
    for (let n = 0; n < 6; n++) controller.failed(String(n), `/image-${n}`);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(2);
    controller.hostDisconnected();
    expect(
      fetch.mock.calls.every(([, options]) => options.signal.aborted),
    ).toBe(true);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("ignores a removed row's late response while allowing a new source to recover", async () => {
    const { controller, create, revoke } = setup();
    const pending: Array<(response: Response) => void> = [];
    const fetch = vi
      .fn()
      .mockImplementation(
        () => new Promise<Response>((resolve) => pending.push(resolve)),
      );
    vi.stubGlobal("fetch", fetch);
    controller.failed("old", "/old.webp");
    await vi.advanceTimersByTimeAsync(1000);
    controller.retain(new Set(["new"]));
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    controller.failed("new", "/new.webp");
    await vi.advanceTimersByTimeAsync(1000);
    pending[0]!(new Response("stale"));
    pending[1]!(new Response("fresh"));
    await vi.advanceTimersByTimeAsync(0);
    expect(create).toHaveBeenCalledOnce();
    expect(controller.url("old")).toBeUndefined();
    expect(controller.url("new")).toBe("blob:thumbnail-1");
    controller.hostDisconnected();
    expect(revoke).toHaveBeenCalledWith("blob:thumbnail-1");
  });

  it("retires a candidate cancelled during decode without publishing it", async () => {
    const { controller, decode, revoke, host } = setup();
    let finish!: () => void;
    decode.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => new Response("image")),
    );
    controller.failed("review", "/review.webp");
    await vi.advanceTimersByTimeAsync(1000);
    controller.hostDisconnected();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.url("review")).toBeUndefined();
    expect(host.requestUpdate).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:thumbnail-1");
  });
});
