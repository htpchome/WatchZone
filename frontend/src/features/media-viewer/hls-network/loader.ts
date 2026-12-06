import type {
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from "hls.js";

import type { MediaNetworkBroker } from "./index";

// Playlists and init segments need a complete response. Progressive media does
// not retain delivered bytes; bound only the data waiting for delivery.
const MAX_RETAINED_BYTES = 20_000_000;
const PROGRESS_BYTES = 128 * 1024;

type NetworkBroker = Pick<MediaNetworkBroker, "request">;
type LoaderConstructor = new <Context extends LoaderContext = LoaderContext>(
  config: HlsConfig,
) => Loader<Context>;

/** Keep hls.js and its video in the document; delegate only their HTTP work. */
export function createHlsNetworkLoader(
  broker: NetworkBroker,
  resolveUrl: (url: string) => Promise<string>,
): LoaderConstructor {
  return class<
    Context extends LoaderContext = LoaderContext,
  > implements Loader<Context> {
    context: Context | null = null;
    stats: LoaderStats = {
      aborted: false,
      loaded: 0,
      retry: 0,
      total: 0,
      chunkCount: 0,
      bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 },
      parsing: { start: 0, end: 0 },
      buffering: { start: 0, first: 0, end: 0 },
    };

    private config!: LoaderConfiguration;
    private callbacks!: LoaderCallbacks<Context>;
    private request: { cancel(): void } | undefined;
    private timer: ReturnType<typeof setTimeout> | undefined;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;
    private generation = 0;
    private settled = false;
    private destroyed = false;
    private headers = new Headers();
    private responseUrl = "";
    private responseStatus = 0;
    private chunks: Uint8Array[] = [];
    private retained = 0;
    private progressive = false;
    private threshold = PROGRESS_BYTES;

    load(
      context: Context,
      config: LoaderConfiguration,
      callbacks: LoaderCallbacks<Context>,
    ): void {
      if (this.context || this.destroyed) {
        throw new Error("A media loader can load only once");
      }
      this.context = context;
      this.config = config;
      this.callbacks = callbacks;
      this.progressive =
        context.responseType === "arraybuffer" &&
        Boolean(callbacks.onProgress) &&
        Number.isFinite(config.highWaterMark);
      this.threshold = Math.max(
        0,
        Math.min(config.highWaterMark ?? PROGRESS_BYTES, PROGRESS_BYTES),
      );
      this.start();
    }

    abort(): void {
      if (this.settled || this.destroyed || !this.context) return;
      this.stats.aborted = true;
      this.settled = true;
      this.cancelAttempt();
      this.callbacks.onAbort?.(this.stats, this.context, null);
    }

    destroy(): void {
      this.destroyed = true;
      this.settled = true;
      this.cancelAttempt();
      this.context = null;
    }

    getResponseHeader(name: string): string | null {
      return this.headers.get(name);
    }

    getCacheAge(): number | null {
      const value = this.headers.get("age");
      const age = value === null ? NaN : Number(value);
      return Number.isFinite(age) && age >= 0 ? age : null;
    }

    private current(generation: number): boolean {
      return !this.settled && !this.destroyed && generation === this.generation;
    }

    private start(): void {
      const generation = ++this.generation;
      this.stats.loaded = this.stats.total = this.stats.chunkCount = 0;
      this.stats.loading = { start: performance.now(), first: 0, end: 0 };
      this.headers = new Headers();
      this.responseStatus = 0;
      this.responseUrl = this.context!.url;
      const policy = this.config.loadPolicy;
      this.armTimeout(
        Math.min(policy.maxTimeToFirstByteMs || Infinity, policy.maxLoadTimeMs),
        generation,
      );
      void resolveUrl(this.context!.url).then(
        (url) => {
          if (!this.current(generation)) return;
          const context = this.context!;
          // hls.js represents a non-ranged fragment with start/end both 0.
          // Those sentinel values must not become an invalid HTTP byte range.
          const ranged =
            context.rangeEnd !== undefined
              ? context.rangeEnd > (context.rangeStart ?? 0)
              : (context.rangeStart ?? 0) > 0;
          try {
            const request = broker.request(
              url,
              {
                headers: context.headers,
                ...(ranged
                  ? {
                      rangeStart: context.rangeStart ?? 0,
                      rangeEnd: context.rangeEnd,
                    }
                  : {}),
              },
              {
                onHeaders: (response) => {
                  if (!this.current(generation)) return;
                  this.responseUrl = response.url;
                  this.responseStatus = response.status;
                  this.headers = new Headers(response.headers);
                  this.stats.loading.first = performance.now();
                  if (response.status < 200 || response.status >= 300) {
                    this.fail(false, response.status);
                    return;
                  }
                  const range = /^bytes (\d+)-(\d+)\//i.exec(
                    this.headers.get("content-range") ?? "",
                  );
                  const length = range
                    ? Number(range[2]) - Number(range[1]) + 1
                    : Number(this.headers.get("content-length"));
                  this.stats.total =
                    Number.isFinite(length) && length >= 0 ? length : 0;
                  this.armTimeout(
                    policy.maxLoadTimeMs -
                      (performance.now() - this.stats.loading.start),
                    generation,
                  );
                },
                onChunk: (bytes) => {
                  if (!this.current(generation)) return;
                  this.stats.loaded += bytes.byteLength;
                  this.chunks.push(new Uint8Array(bytes));
                  this.retained += bytes.byteLength;
                  if (this.retained > MAX_RETAINED_BYTES) {
                    this.fail(false, 0, "Media response exceeded buffer limit");
                  } else if (
                    this.progressive &&
                    this.retained >= this.threshold
                  ) {
                    this.deliverProgress();
                  }
                },
                onComplete: () => {
                  if (!this.current(generation)) return;
                  this.complete(generation);
                },
                onError: () => {
                  if (this.current(generation)) this.fail(false, 0);
                },
              },
            );
            // A broker may settle synchronously (e.g. a closed worker). Never
            // keep a handle after a callback already invalidated this attempt.
            if (this.current(generation)) this.request = request;
            else request.cancel();
          } catch {
            if (this.current(generation)) this.fail(false, 0);
          }
        },
        () => {
          if (this.current(generation)) this.fail(false, 0);
        },
      );
    }

    private armTimeout(delay: number, generation: number): void {
      clearTimeout(this.timer);
      this.timer = undefined;
      if (!Number.isFinite(delay)) return;
      this.timer = setTimeout(
        () => {
          if (this.current(generation)) this.fail(true, this.responseStatus);
        },
        Math.max(0, delay),
      );
    }

    private takeBytes(): ArrayBuffer {
      const data = new Uint8Array(this.retained);
      let offset = 0;
      for (const chunk of this.chunks) {
        data.set(chunk, offset);
        offset += chunk.byteLength;
      }
      this.chunks = [];
      this.retained = 0;
      return data.buffer;
    }

    private deliverProgress(): void {
      const bytes = this.takeBytes();
      this.callbacks.onProgress!(this.stats, this.context!, bytes, null);
    }

    private complete(generation: number): void {
      let data: string | ArrayBuffer | object;
      if (this.progressive) {
        if (this.retained) this.deliverProgress();
        if (!this.current(generation)) return;
        data = new ArrayBuffer(0);
      } else {
        const bytes = this.takeBytes();
        if (this.context!.responseType === "arraybuffer") data = bytes;
        else {
          const text = new TextDecoder().decode(bytes);
          try {
            data =
              this.context!.responseType === "json"
                ? (JSON.parse(text) as object)
                : text;
          } catch {
            this.fail(false, 0, "Invalid media response");
            return;
          }
        }
      }
      if (!this.progressive && this.callbacks.onProgress) {
        this.callbacks.onProgress(
          this.stats,
          this.context!,
          data as string | ArrayBuffer,
          null,
        );
        if (!this.current(generation)) return;
      }
      this.stats.loading.end = performance.now();
      this.stats.total ||= this.stats.loaded;
      this.settled = true;
      clearTimeout(this.timer);
      this.request = undefined;
      this.callbacks.onSuccess(
        { url: this.responseUrl, code: this.responseStatus, data },
        this.stats,
        this.context!,
        null,
      );
    }

    private fail(timeout: boolean, code: number, message?: string): void {
      const retry = timeout
        ? this.config.loadPolicy.timeoutRetry
        : this.config.loadPolicy.errorRetry;
      const retryCount = this.stats.retry;
      let allowed = Boolean(
        retry &&
        retryCount < retry.maxNumRetry &&
        (timeout ||
          (code === 0 && navigator.onLine === false) ||
          (code > 0 && (code < 400 || code >= 500))),
      );
      if (retry?.shouldRetry && retryCount < retry.maxNumRetry) {
        allowed = retry.shouldRetry(
          retry,
          retryCount,
          timeout,
          { url: this.responseUrl, code },
          allowed,
        );
      }
      this.cancelAttempt();
      if (allowed && retry) {
        this.stats.retry++;
        const delay = Math.min(
          retry.retryDelayMs *
            (retry.backoff === "linear" ? 1 : 2 ** retryCount),
          retry.maxRetryDelayMs,
        );
        this.retryTimer = setTimeout(() => {
          this.retryTimer = undefined;
          if (!this.settled && !this.destroyed) this.start();
        }, delay);
        return;
      }
      this.settled = true;
      this.stats.loading.end = performance.now();
      if (timeout) {
        this.callbacks.onTimeout(this.stats, this.context!, null);
      } else {
        this.callbacks.onError(
          { code, text: message ?? "Media request failed" },
          this.context!,
          null,
          this.stats,
        );
      }
    }

    private cancelAttempt(): void {
      ++this.generation;
      clearTimeout(this.timer);
      clearTimeout(this.retryTimer);
      this.timer = this.retryTimer = undefined;
      const request = this.request;
      this.request = undefined;
      this.chunks = [];
      this.retained = 0;
      request?.cancel();
    }
  };
}
