import {
  APP_BUILD,
  APP_VERSION,
  INTEGRATION_ID,
} from "../../../core/constants";
import type { HomeAssistantApi } from "../../../core/home-assistant";
import {
  MEDIA_NETWORK_MAX_REQUESTS,
  MEDIA_NETWORK_PROTOCOL,
  MEDIA_NETWORK_STARTUP_MS,
  MEDIA_NETWORK_TIMEOUT_MS,
  mediaNetworkHeaders,
  mediaNetworkUrl,
  type MediaNetworkCallbacks,
  type MediaNetworkCommand,
  type MediaNetworkEvent,
  type MediaNetworkRequestOptions,
} from "./protocol";
export type {
  MediaNetworkCallbacks,
  MediaNetworkRequestOptions,
  MediaNetworkResponseHeaders,
} from "./protocol";

export interface MediaNetworkBroker {
  request(
    url: string,
    options: MediaNetworkRequestOptions,
    callbacks: MediaNetworkCallbacks,
  ): { cancel(): void };
  close(): void;
}
interface PendingRequest {
  readonly callbacks: MediaNetworkCallbacks;
  timer: ReturnType<typeof setTimeout>;
}
class WorkerMediaNetworkBroker implements MediaNetworkBroker {
  private readonly requests = new Map<number, PendingRequest>();
  private nextId = 0;
  private closed = false;
  constructor(
    private readonly worker: Worker,
    private readonly onFailure: (error: Error) => void,
  ) {
    worker.onmessage = ({ data }: MessageEvent<MediaNetworkEvent>) =>
      this.receive(data);
    worker.onerror = (event) => {
      event.preventDefault();
      this.fail();
    };
    worker.onmessageerror = () => this.fail();
  }
  request(
    url: string,
    options: MediaNetworkRequestOptions,
    callbacks: MediaNetworkCallbacks,
  ): { cancel(): void } {
    if (this.closed) throw new Error("Media network session is closed.");
    if (this.requests.size >= MEDIA_NETWORK_MAX_REQUESTS) {
      throw new Error("Too many concurrent media requests.");
    }
    const command: MediaNetworkCommand = {
      type: "open",
      id: ++this.nextId,
      url: mediaNetworkUrl(url),
      headers: mediaNetworkHeaders(options),
    };
    const request: PendingRequest = {
      callbacks,
      timer: setTimeout(
        () => this.timeout(command.id),
        MEDIA_NETWORK_TIMEOUT_MS,
      ),
    };
    this.requests.set(command.id, request);
    this.worker.postMessage(command);
    return { cancel: () => this.cancel(command.id) };
  }
  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const request of this.requests.values()) clearTimeout(request.timer);
    this.requests.clear();
    this.worker.onmessage = null;
    this.worker.onerror = null;
    this.worker.onmessageerror = null;
    this.worker.terminate();
  }
  private cancel(id: number): void {
    const request = this.requests.get(id);
    if (!request) return;
    clearTimeout(request.timer);
    this.requests.delete(id);
    this.worker.postMessage({
      type: "cancel",
      id,
    } satisfies MediaNetworkCommand);
  }
  private timeout(id: number): void {
    const request = this.requests.get(id);
    this.cancel(id);
    request?.callbacks.onError(new Error("Media network request timed out."));
  }
  private receive(event: MediaNetworkEvent): void {
    if (this.closed || event.type === "ready") return;
    const request = this.requests.get(event.id);
    if (!request) return;
    clearTimeout(request.timer);
    if (event.type === "complete" || event.type === "error") {
      this.requests.delete(event.id);
      if (event.type === "complete") request.callbacks.onComplete();
      else
        request.callbacks.onError(new Error("Media network request failed."));
      return;
    }
    request.timer = setTimeout(
      () => this.timeout(event.id),
      MEDIA_NETWORK_TIMEOUT_MS,
    );
    try {
      if (event.type === "headers") request.callbacks.onHeaders(event);
      else if (event.type === "chunk") request.callbacks.onChunk(event.data);
      else {
        this.fail();
        return;
      }
      // A callback may synchronously cancel or close its owning player.
      if (this.requests.has(event.id))
        this.worker.postMessage({
          type: "pull",
          id: event.id,
        } satisfies MediaNetworkCommand);
    } catch {
      this.cancel(event.id);
      request.callbacks.onError(new Error("Unable to consume media response."));
    }
  }
  private fail(): void {
    if (this.closed) return;
    // Session failure has one owner; it tears down HLS and reports the useful error.
    this.close();
    this.onFailure(new Error("Media network worker stopped unexpectedly."));
  }
}

const registrations = new Map<string, Promise<ServiceWorkerRegistration>>();
function activated(
  registration: ServiceWorkerRegistration,
): Promise<ServiceWorkerRegistration> {
  if (registration.active?.state === "activated")
    return Promise.resolve(registration);
  return new Promise((resolve, reject) => {
    const worker =
      registration.installing ?? registration.waiting ?? registration.active;
    if (!worker) {
      reject(new Error("Media network registration has no worker."));
      return;
    }
    const timer = setTimeout(
      () => finish(new Error("Media network registration timed out.")),
      MEDIA_NETWORK_STARTUP_MS,
    );
    const finish = (error?: Error): void => {
      clearTimeout(timer);
      worker.removeEventListener("statechange", changed);
      if (error) reject(error);
      else resolve(registration);
    };
    const changed = (): void => {
      if (worker.state === "activated") finish();
      else if (worker.state === "redundant")
        finish(new Error("Media network registration failed."));
    };
    worker.addEventListener("statechange", changed);
    changed();
  });
}
function bounded<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error, result?: T): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(result!);
    };
    const abort = (): void =>
      finish(new DOMException("Media network startup canceled.", "AbortError"));
    const timer = setTimeout(
      () => finish(new Error("Media network startup timed out.")),
      MEDIA_NETWORK_STARTUP_MS,
    );
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    void work.then(
      (result) => finish(undefined, result),
      () => finish(new Error("Unable to initialize media network worker.")),
    );
  });
}

/** Isolates only this player's worker client; Home Assistant retains its document controller. */
export async function openMediaNetworkBroker(
  api: HomeAssistantApi,
  onFailure: (error: Error) => void,
  signal?: AbortSignal,
): Promise<MediaNetworkBroker | undefined> {
  if (typeof Worker === "undefined" || !navigator.serviceWorker?.controller)
    return undefined;
  if (signal?.aborted)
    throw new DOMException("Media network startup canceled.", "AbortError");
  const base = new URL(
    api.resolveUrl(`/${INTEGRATION_ID}/frontend/media-network/`),
    window.location.href,
  );
  if (base.origin !== window.location.origin)
    throw new Error("Media network worker requires the Home Assistant origin.");
  const revision = new URLSearchParams({ v: APP_VERSION, build: APP_BUILD });
  const isolationUrl = new URL(`isolation-worker.js?${revision}`, base).href;
  const workerUrl = new URL(`network-worker.js?${revision}`, base).href;
  let registration = registrations.get(isolationUrl);
  if (!registration) {
    registration = navigator.serviceWorker
      .register(isolationUrl, { scope: base.pathname, updateViaCache: "none" })
      .then(activated);
    registrations.set(isolationUrl, registration);
    void registration.catch(() => {
      if (registrations.get(isolationUrl) === registration)
        registrations.delete(isolationUrl);
    });
  }
  await bounded(registration, signal);
  if (signal?.aborted)
    throw new DOMException("Media network startup canceled.", "AbortError");
  const worker = new Worker(workerUrl, { type: "module" });
  try {
    await bounded(
      new Promise<void>((resolve, reject) => {
        worker.onerror = (event) => {
          event.preventDefault();
          reject(new Error("Media network worker startup failed."));
        };
        worker.onmessageerror = () =>
          reject(new Error("Invalid media network worker response."));
        worker.onmessage = ({ data }: MessageEvent<MediaNetworkEvent>) => {
          if (
            data.type !== "ready" ||
            data.protocol !== MEDIA_NETWORK_PROTOCOL
          ) {
            reject(new Error("Incompatible media network worker."));
            return;
          }
          // Chromium does not expose serviceWorker on dedicated worker navigators.
          if (
            data.controller !== undefined &&
            (!data.controller ||
              new URL(data.controller).pathname !==
                new URL(isolationUrl).pathname)
          ) {
            reject(new Error("Media network worker is not isolated."));
            return;
          }
          resolve();
        };
      }),
      signal,
    );
    if (signal?.aborted)
      throw new DOMException("Media network startup canceled.", "AbortError");
    return new WorkerMediaNetworkBroker(worker, onFailure);
  } catch (error) {
    worker.terminate();
    throw error;
  }
}
