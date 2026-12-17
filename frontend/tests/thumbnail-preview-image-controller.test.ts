import type { ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThumbnailPreviewImageController } from "../src/ui/activity-list/thumbnail-preview-image.controller";

function setup() {
  let source: string | undefined = "/preview.gif";
  const failed = vi.fn();
  const host: ReactiveControllerHost = {
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
  const create = vi.fn().mockImplementation(() => `blob:${Math.random()}`);
  const revoke = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
  const controller = new ThumbnailPreviewImageController(
    host,
    () => source,
    failed,
  );
  return {
    controller,
    create,
    revoke,
    failed,
    show(value: string | undefined) {
      source = value;
      controller.hostUpdate();
      controller.hostUpdated();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("thumbnail preview image lifecycle", () => {
  it("restarts from retained bytes and releases each decoder on close", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response("GIF89a", { headers: { "Content-Type": "image/gif" } }),
      );
    vi.stubGlobal("fetch", fetch);
    const { controller, show, create, revoke } = setup();
    show("/preview.gif");
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].type).toBe("image/gif");
    const first = controller.url;
    show(undefined);
    expect(revoke).toHaveBeenCalledWith(first);
    show("/preview.gif");
    expect(controller.url).not.toBe(first);
    expect(create.mock.calls[1][0].type).toBe("image/gif");
    expect(fetch).toHaveBeenCalledTimes(1);
    const second = controller.url;
    controller.hostDisconnected();
    expect(revoke).toHaveBeenCalledWith(second);
    expect(controller.url).toBeUndefined();
    show("/preview.gif");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    controller.hostDisconnected();
  });

  it("coalesces hover changes behind an in-flight preview without aborting it", async () => {
    let resolve!: (response: Response) => void;
    const fetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const { controller, show, create, failed } = setup();
    show("/preview.gif");
    const signal = fetch.mock.calls[0][1].signal as AbortSignal;
    show("/skipped.gif");
    show("/latest.gif");
    expect(signal.aborted).toBe(false);
    expect(fetch).toHaveBeenCalledOnce();
    resolve(new Response("GIF89a"));
    await new Promise((done) => setTimeout(done, 0));
    expect(create).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
    controller.hostUpdated();
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "/preview.gif",
      "/latest.gif",
    ]);
    const latestSignal = fetch.mock.calls[1][1].signal as AbortSignal;
    controller.hostDisconnected();
    expect(latestSignal.aborted).toBe(true);
  });

  it("cancels an oversized image rather than retaining unlimited bytes", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(16 * 1024 * 1024 + 1));
      },
      cancel,
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
    const { controller, show, create, failed } = setup();
    show("/preview.gif");
    await vi.waitFor(() => expect(failed).toHaveBeenCalledTimes(1));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    controller.hostDisconnected();
  });
});
