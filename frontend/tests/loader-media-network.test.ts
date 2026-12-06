import type {
  HlsConfig,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
} from "hls.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  MediaNetworkCallbacks,
  MediaNetworkRequestOptions,
} from "../src/features/media-viewer/hls-network/index";
import { createHlsNetworkLoader } from "../src/features/media-viewer/hls-network/loader";

function setup(
  contextOverrides: Partial<LoaderContext> = {},
  configuration: Partial<LoaderConfiguration> = {},
  resolveUrl = vi.fn(async (url: string) => `${url}?signed`),
) {
  const requests: {
    url: string;
    options: MediaNetworkRequestOptions;
    callbacks: MediaNetworkCallbacks;
    cancel: ReturnType<typeof vi.fn>;
  }[] = [];
  const broker = {
    request: vi.fn(
      (
        url: string,
        options: MediaNetworkRequestOptions,
        callbacks: MediaNetworkCallbacks,
      ) => {
        const cancel = vi.fn();
        requests.push({ url, options, callbacks, cancel });
        return { cancel };
      },
    ),
  };
  const Loader = createHlsNetworkLoader(broker, resolveUrl);
  const loader = new Loader({} as HlsConfig);
  const context = {
    url: "/media/segment.m4s",
    responseType: "arraybuffer",
    type: "media-fragment",
    ...contextOverrides,
  } as LoaderContext;
  const config: LoaderConfiguration = {
    loadPolicy: {
      maxTimeToFirstByteMs: 1000,
      maxLoadTimeMs: 2000,
      timeoutRetry: null,
      errorRetry: null,
    },
    timeout: 2000,
    maxRetry: 0,
    retryDelay: 0,
    maxRetryDelay: 0,
    highWaterMark: 128 * 1024,
    ...configuration,
  };
  const callbacks: LoaderCallbacks<LoaderContext> = {
    onSuccess: vi.fn(),
    onProgress: vi.fn(),
    onError: vi.fn(),
    onTimeout: vi.fn(),
    onAbort: vi.fn(),
  };
  loader.load(context, config, callbacks);
  const headers = (
    status = 200,
    responseHeaders: Record<string, string> = {},
    index = requests.length - 1,
  ) =>
    requests[index].callbacks.onHeaders({
      status,
      statusText: status === 200 ? "OK" : "Unavailable",
      url: "https://ha.example/media/segment.m4s?signed",
      headers: responseHeaders,
    });
  return { loader, context, config, callbacks, requests, headers, broker };
}

async function signed() {
  await Promise.resolve();
  await Promise.resolve();
}

afterEach(() => {
  vi.useRealTimers();
});

describe("worker HLS loader boundary", () => {
  it("signs before opening transport and preserves headers and exclusive ranges", async () => {
    const state = setup({
      headers: { "X-Media": "value" },
      rangeStart: 40,
      rangeEnd: 80,
    });
    expect(state.requests).toHaveLength(0);
    await signed();
    expect(state.requests[0]).toMatchObject({
      url: "/media/segment.m4s?signed",
      options: {
        headers: { "X-Media": "value" },
        rangeStart: 40,
        rangeEnd: 80,
      },
    });
    state.headers(206, { "Content-Range": "bytes 40-79/200", Age: "12" });
    expect(state.loader.stats.total).toBe(40);
    expect(state.loader.getResponseHeader?.("CONTENT-range")).toBe(
      "bytes 40-79/200",
    );
    expect(state.loader.getCacheAge?.()).toBe(12);
    state.loader.destroy();
  });

  it("omits the zero byte-range sentinel used by ordinary HLS fragments", async () => {
    const state = setup({ rangeStart: 0, rangeEnd: 0 });
    await signed();
    expect(state.requests[0].options).not.toHaveProperty("rangeStart");
    expect(state.requests[0].options).not.toHaveProperty("rangeEnd");
    state.headers();
    state.requests[0].callbacks.onChunk(new ArrayBuffer(1));
    state.requests[0].callbacks.onComplete();
    expect(state.callbacks.onSuccess).toHaveBeenCalledOnce();
  });

  it("streams ordered bounded chunks without returning a duplicate fragment", async () => {
    const state = setup();
    await signed();
    state.headers(200, { "Content-Length": "143360" });
    state.requests[0].callbacks.onChunk(
      new Uint8Array(60 * 1024).fill(1).buffer,
    );
    expect(state.callbacks.onProgress).not.toHaveBeenCalled();
    state.requests[0].callbacks.onChunk(
      new Uint8Array(80 * 1024).fill(2).buffer,
    );
    const progress = vi.mocked(state.callbacks.onProgress!).mock.calls[0][2];
    expect(progress).toBeInstanceOf(ArrayBuffer);
    expect(new Uint8Array(progress as ArrayBuffer)[60 * 1024]).toBe(2);
    expect((progress as ArrayBuffer).byteLength).toBe(140 * 1024);
    state.requests[0].callbacks.onComplete();
    expect(state.callbacks.onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({ code: 200, data: new ArrayBuffer(0) }),
      state.loader.stats,
      state.context,
      null,
    );
    expect(state.loader.stats.loaded).toBe(140 * 1024);
    // hls.js owns the counter when it transmuxes each progress callback.
    expect(state.loader.stats.chunkCount).toBe(0);
  });

  it("delivers the final partial chunk and handles abort from a progress callback", async () => {
    const state = setup();
    await signed();
    state.headers();
    state.requests[0].callbacks.onChunk(new Uint8Array([1, 2]).buffer);
    vi.mocked(state.callbacks.onProgress!).mockImplementation(() => {
      state.loader.abort();
    });
    state.requests[0].callbacks.onComplete();
    expect(state.callbacks.onProgress).toHaveBeenCalledOnce();
    expect(state.requests[0].cancel).toHaveBeenCalledOnce();
    expect(state.callbacks.onAbort).toHaveBeenCalledOnce();
    expect(state.callbacks.onSuccess).not.toHaveBeenCalled();
  });

  it.each(["text", "json", "arraybuffer"])(
    "preserves complete %s responses and nonprogressive callbacks",
    async (responseType) => {
      const state = setup({ responseType }, { highWaterMark: Infinity });
      await signed();
      state.headers();
      const bytes = new TextEncoder().encode('{"media":true}').buffer;
      state.requests[0].callbacks.onChunk(bytes);
      state.requests[0].callbacks.onComplete();
      const data =
        responseType === "arraybuffer"
          ? bytes
          : responseType === "json"
            ? { media: true }
            : '{"media":true}';
      expect(state.callbacks.onProgress).toHaveBeenCalledWith(
        state.loader.stats,
        state.context,
        data,
        null,
      );
      expect(state.callbacks.onSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ data }),
        state.loader.stats,
        state.context,
        null,
      );
    },
  );

  it("does not open a request after cancellation while signing", async () => {
    let resolve!: (url: string) => void;
    const resolver = vi.fn(
      () => new Promise<string>((done) => (resolve = done)),
    );
    const state = setup({}, {}, resolver);
    state.loader.abort();
    state.loader.abort();
    resolve("/signed");
    await signed();
    expect(state.requests).toHaveLength(0);
    expect(state.callbacks.onAbort).toHaveBeenCalledOnce();
    expect(state.loader.stats.aborted).toBe(true);
  });

  it("destroy aborts the network once and suppresses queued worker messages", async () => {
    const state = setup();
    await signed();
    state.headers();
    state.loader.destroy();
    state.loader.destroy();
    const request = state.requests[0];
    request.callbacks.onChunk(new ArrayBuffer(5));
    request.callbacks.onComplete();
    request.callbacks.onError(new Error("private signed URL"));
    expect(request.cancel).toHaveBeenCalledOnce();
    for (const callback of Object.values(state.callbacks)) {
      expect(callback).not.toHaveBeenCalled();
    }
  });

  it("enforces time to first byte including asynchronous signing", async () => {
    vi.useFakeTimers();
    let resolve!: (url: string) => void;
    const state = setup(
      {},
      {},
      vi.fn(() => new Promise<string>((done) => (resolve = done))),
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.callbacks.onTimeout).toHaveBeenCalledOnce();
    resolve("/late");
    await signed();
    expect(state.requests).toHaveLength(0);
    expect(state.callbacks.onError).not.toHaveBeenCalled();
  });

  it("enforces the entire load deadline after headers and partial progress", async () => {
    vi.useFakeTimers();
    const state = setup();
    await signed();
    await vi.advanceTimersByTimeAsync(500);
    state.headers();
    state.requests[0].callbacks.onChunk(new ArrayBuffer(1));
    await vi.advanceTimersByTimeAsync(1499);
    expect(state.callbacks.onTimeout).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    state.requests[0].callbacks.onComplete();
    expect(state.requests[0].cancel).toHaveBeenCalledOnce();
    expect(state.callbacks.onTimeout).toHaveBeenCalledOnce();
    expect(state.callbacks.onSuccess).not.toHaveBeenCalled();
  });

  it("retries server failure with policy backoff but discards stale attempt callbacks", async () => {
    vi.useFakeTimers();
    const state = setup();
    state.config.loadPolicy.errorRetry = {
      maxNumRetry: 2,
      retryDelayMs: 100,
      maxRetryDelayMs: 500,
    };
    await signed();
    state.headers(503);
    expect(state.requests[0].cancel).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(100);
    state.requests[0].callbacks.onComplete();
    state.headers(503);
    await vi.advanceTimersByTimeAsync(199);
    expect(state.requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    state.headers();
    state.requests[2].callbacks.onChunk(new ArrayBuffer(3));
    state.requests[2].callbacks.onComplete();
    expect(state.callbacks.onSuccess).toHaveBeenCalledOnce();
    expect(state.callbacks.onError).not.toHaveBeenCalled();
    expect(state.loader.stats.retry).toBe(2);
    expect(state.loader.stats.loaded).toBe(3);
  });

  it("reports HTTP authorization failures once without leaking response URLs", async () => {
    const state = setup();
    state.config.loadPolicy.errorRetry = {
      maxNumRetry: 2,
      retryDelayMs: 100,
      maxRetryDelayMs: 500,
    };
    await signed();
    state.headers(403);
    expect(state.callbacks.onError).toHaveBeenCalledWith(
      { code: 403, text: "Media request failed" },
      state.context,
      null,
      state.loader.stats,
    );
    expect(state.requests[0].cancel).toHaveBeenCalledOnce();
    state.loader.abort();
    expect(state.callbacks.onAbort).not.toHaveBeenCalled();
  });

  it("cancels pending retries when the loader is destroyed", async () => {
    vi.useFakeTimers();
    const state = setup();
    state.config.loadPolicy.timeoutRetry = {
      maxNumRetry: 2,
      retryDelayMs: 100,
      maxRetryDelayMs: 500,
    };
    await signed();
    await vi.advanceTimersByTimeAsync(1000);
    state.loader.destroy();
    await vi.runAllTimersAsync();
    expect(state.requests).toHaveLength(1);
    expect(state.callbacks.onTimeout).not.toHaveBeenCalled();
    expect(state.callbacks.onAbort).not.toHaveBeenCalled();
  });

  it("honors a policy veto and never retries after terminal error", async () => {
    vi.useFakeTimers();
    const state = setup();
    const shouldRetry = vi.fn(() => false);
    state.config.loadPolicy.errorRetry = {
      maxNumRetry: 2,
      retryDelayMs: 100,
      maxRetryDelayMs: 500,
      shouldRetry,
    };
    await signed();
    state.headers(503);
    await vi.runAllTimersAsync();
    expect(shouldRetry).toHaveBeenCalledWith(
      state.config.loadPolicy.errorRetry,
      0,
      false,
      expect.objectContaining({ code: 503 }),
      true,
    );
    expect(state.requests).toHaveLength(1);
    expect(state.callbacks.onError).toHaveBeenCalledOnce();
  });

  it("reports malformed JSON without exposing response content", async () => {
    const state = setup({ responseType: "json" });
    await signed();
    state.headers();
    state.requests[0].callbacks.onChunk(
      new TextEncoder().encode("private response").buffer,
    );
    state.requests[0].callbacks.onComplete();
    expect(state.callbacks.onError).toHaveBeenCalledWith(
      { code: 0, text: "Invalid media response" },
      state.context,
      null,
      state.loader.stats,
    );
    expect(state.callbacks.onSuccess).not.toHaveBeenCalled();
  });

  it("cancels a handle returned after synchronous broker failure", async () => {
    const state = setup();
    const cancel = vi.fn();
    state.broker.request.mockImplementation((_url, _options, callbacks) => {
      callbacks.onError(new Error("closed transport"));
      return { cancel };
    });
    await signed();
    expect(cancel).toHaveBeenCalledOnce();
    expect(state.callbacks.onError).toHaveBeenCalledOnce();
    state.loader.destroy();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("bounds retained whole responses without restricting streamed duration", async () => {
    const state = setup();
    await signed();
    state.headers();
    for (let index = 0; index < 170; index++) {
      state.requests[0].callbacks.onChunk(new ArrayBuffer(128 * 1024));
    }
    state.requests[0].callbacks.onComplete();
    expect(state.loader.stats.loaded).toBeGreaterThan(20_000_000);
    expect(state.callbacks.onSuccess).toHaveBeenCalledOnce();
    const init = setup({}, { highWaterMark: Infinity });
    await signed();
    init.headers();
    init.requests[0].callbacks.onChunk(new ArrayBuffer(20_000_001));
    expect(init.callbacks.onError).toHaveBeenCalledWith(
      { code: 0, text: "Media response exceeded buffer limit" },
      init.context,
      null,
      init.loader.stats,
    );
    expect(init.requests[0].cancel).toHaveBeenCalledOnce();
  });
});
