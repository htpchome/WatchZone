/** Private, versioned protocol between one recorded player and its network worker. */
export const MEDIA_NETWORK_PROTOCOL = 1;
export const MEDIA_NETWORK_TIMEOUT_MS = 30_000;
export const MEDIA_NETWORK_STARTUP_MS = 10_000;
export const MEDIA_NETWORK_MAX_REQUESTS = 8;
export const MEDIA_NETWORK_CHUNK_BYTES = 64 * 1024;

export interface MediaNetworkRequestOptions {
  readonly headers?: Readonly<Record<string, string>>;
  readonly rangeStart?: number;
  /** Exclusive end, matching the managed HLS loader contract. */
  readonly rangeEnd?: number;
}
export interface MediaNetworkResponseHeaders {
  readonly url: string;
  readonly status: number;
  readonly statusText: string;
  readonly headers: Readonly<Record<string, string>>;
}
export interface MediaNetworkCallbacks {
  onHeaders(response: MediaNetworkResponseHeaders): void;
  onChunk(data: ArrayBuffer): void;
  onComplete(): void;
  onError(error: Error): void;
}
export type MediaNetworkCommand =
  | {
      readonly type: "open";
      readonly id: number;
      readonly url: string;
      readonly headers: Readonly<Record<string, string>>;
    }
  | { readonly type: "pull" | "cancel"; readonly id: number };
export type MediaNetworkEvent =
  | {
      readonly type: "ready";
      readonly protocol: number;
      readonly controller: string | null | undefined;
    }
  | ({
      readonly type: "headers";
      readonly id: number;
    } & MediaNetworkResponseHeaders)
  | { readonly type: "chunk"; readonly id: number; readonly data: ArrayBuffer }
  | { readonly type: "complete" | "error"; readonly id: number };

export function mediaNetworkHeaders(
  options: MediaNetworkRequestOptions,
): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    const key = name.toLowerCase();
    if (
      !["accept", "range", "if-range"].includes(key) ||
      value.length > 1024 ||
      /[\r\n]/.test(value)
    ) {
      throw new Error("Unsupported media request headers.");
    }
    headers[key] = value;
  }
  const { rangeStart, rangeEnd } = options;
  if (rangeStart !== undefined || rangeEnd !== undefined) {
    if (
      !Number.isSafeInteger(rangeStart) ||
      rangeStart! < 0 ||
      (rangeEnd !== undefined &&
        (!Number.isSafeInteger(rangeEnd) || rangeEnd <= rangeStart!))
    ) {
      throw new Error("Invalid media byte range.");
    }
    headers.range = `bytes=${rangeStart}-${rangeEnd === undefined ? "" : rangeEnd - 1}`;
  }
  if (headers.range && !/^bytes=\d+-\d*$/.test(headers.range))
    throw new Error("Invalid media byte range.");
  return headers;
}

export function mediaNetworkUrl(value: string): string {
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new Error("Unsupported media request URL.");
  }
  url.hash = "";
  return url.href;
}
