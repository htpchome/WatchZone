import { afterEach, describe, expect, it, vi } from "vitest";
import type { HomeAssistantApi } from "../src/core/home-assistant";
import { openMediaNetworkBroker } from "../src/features/media-viewer/hls-network";
import {
  mediaNetworkHeaders,
  mediaNetworkUrl,
} from "../src/features/media-viewer/hls-network/protocol";

const workers: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  readonly postMessage = vi.fn();
  readonly terminate = vi.fn();
  constructor() {
    workers.push(this);
    queueMicrotask(() =>
      this.emit({ type: "ready", protocol: 1, controller: undefined }),
    );
  }
  emit(data: unknown): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}
function setup(): {
  api: HomeAssistantApi;
  register: ReturnType<typeof vi.fn>;
} {
  const register = vi
    .fn()
    .mockResolvedValue({ active: { state: "activated" } });
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("navigator", { serviceWorker: { controller: {}, register } });
  return {
    api: {
      resolveUrl: (path: string) => new URL(path, window.location.href).href,
    } as HomeAssistantApi,
    register,
  };
}
afterEach(() => {
  workers.splice(0);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("recorded media network isolation", () => {
  it("converts exclusive ranges and forbids credentials in URLs and headers", () => {
    expect(mediaNetworkHeaders({ rangeStart: 3, rangeEnd: 8 })).toEqual({
      range: "bytes=3-7",
    });
    expect(() =>
      mediaNetworkHeaders({ headers: { Authorization: "secret" } }),
    ).toThrow();
    expect(() => mediaNetworkHeaders({ rangeStart: 8, rangeEnd: 3 })).toThrow();
    expect(() =>
      mediaNetworkUrl("https://user:secret@example.test/video"),
    ).toThrow();
    expect(() => mediaNetworkUrl("blob:https://example.test/id")).toThrow();
    expect(mediaNetworkUrl("https://media.example.test/video#fragment")).toBe(
      "https://media.example.test/video",
    );
  });
  it("leaves uncontrolled documents on the existing media path", async () => {
    const { api } = setup();
    vi.stubGlobal("navigator", { serviceWorker: { controller: null } });
    expect(await openMediaNetworkBroker(api, vi.fn())).toBeUndefined();
    expect(workers).toHaveLength(0);
  });
  it("pulls one chunk at a time, cancels without another pull, and terminates on close", async () => {
    const { api } = setup();
    const failure = vi.fn();
    const broker = (await openMediaNetworkBroker(api, failure))!;
    const worker = workers[0]!;
    const callbacks = {
      onHeaders: vi.fn(),
      onChunk: vi.fn(),
      onComplete: vi.fn(),
      onError: vi.fn(),
    };
    const handle = broker.request(
      "https://media.example.test/clip",
      {},
      callbacks,
    );
    const command = worker.postMessage.mock.calls[0]![0] as { id: number };
    worker.emit({
      type: "headers",
      id: command.id,
      url: "https://media.example.test/clip",
      status: 200,
      statusText: "OK",
      headers: {},
    });
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: "pull",
      id: command.id,
    });
    callbacks.onChunk.mockImplementation(() => handle.cancel());
    worker.emit({ type: "chunk", id: command.id, data: new ArrayBuffer(4) });
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: "cancel",
      id: command.id,
    });
    worker.emit({ type: "complete", id: command.id });
    expect(callbacks.onComplete).not.toHaveBeenCalled();
    broker.close();
    broker.close();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(failure).not.toHaveBeenCalled();
  });
  it("bounds concurrent requests before allocating more callbacks or fetches", async () => {
    const { api } = setup();
    const broker = (await openMediaNetworkBroker(api, vi.fn()))!;
    const callbacks = {
      onHeaders: vi.fn(),
      onChunk: vi.fn(),
      onComplete: vi.fn(),
      onError: vi.fn(),
    };
    for (let count = 0; count < 8; count++)
      broker.request("https://media.example.test/clip", {}, callbacks);
    expect(() =>
      broker.request("https://media.example.test/clip", {}, callbacks),
    ).toThrow("Too many");
    expect(workers[0]!.postMessage).toHaveBeenCalledTimes(8);
    broker.close();
  });
  it("reports one session failure and suppresses dead worker callbacks", async () => {
    const { api } = setup();
    const failure = vi.fn();
    const broker = (await openMediaNetworkBroker(api, failure))!;
    const worker = workers[0]!;
    const crashed = worker.onerror!;
    crashed({ preventDefault: vi.fn() } as unknown as ErrorEvent);
    crashed({ preventDefault: vi.fn() } as unknown as ErrorEvent);
    expect(failure).toHaveBeenCalledTimes(1);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(() =>
      broker.request(
        "https://example.test/clip",
        {},
        {
          onHeaders: vi.fn(),
          onChunk: vi.fn(),
          onComplete: vi.fn(),
          onError: vi.fn(),
        },
      ),
    ).toThrow("closed");
  });
  it("does not allocate a network worker after startup has been canceled", async () => {
    const { api } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(
      openMediaNetworkBroker(api, vi.fn(), controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(workers).toHaveLength(0);
  });
});
