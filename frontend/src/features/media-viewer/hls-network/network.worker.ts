import {
  MEDIA_NETWORK_CHUNK_BYTES,
  MEDIA_NETWORK_MAX_REQUESTS,
  MEDIA_NETWORK_PROTOCOL,
  MEDIA_NETWORK_TIMEOUT_MS,
  mediaNetworkHeaders,
  mediaNetworkUrl,
  type MediaNetworkCommand,
  type MediaNetworkEvent,
} from "./protocol";

const networkScope = globalThis as unknown as {
  navigator: { serviceWorker?: { controller: { scriptURL: string } | null } };
  postMessage(message: MediaNetworkEvent, transfer?: Transferable[]): void;
  addEventListener(
    type: "message",
    listener: (event: MessageEvent<MediaNetworkCommand>) => void,
  ): void;
};
interface RequestState {
  readonly controller: AbortController;
  reader?: ReadableStreamDefaultReader<Uint8Array>;
  remainder?: Uint8Array;
  reading: boolean;
  timer: ReturnType<typeof setTimeout>;
}
const requests = new Map<number, RequestState>();
function cancel(id: number): void {
  const request = requests.get(id);
  if (!request) return;
  requests.delete(id);
  clearTimeout(request.timer);
  request.controller.abort();
  void request.reader?.cancel().catch(() => undefined);
}
function fail(id: number): void {
  if (!requests.has(id)) return;
  cancel(id);
  networkScope.postMessage({ type: "error", id });
}
function touch(id: number, request: RequestState): void {
  clearTimeout(request.timer);
  request.timer = setTimeout(() => fail(id), MEDIA_NETWORK_TIMEOUT_MS);
}
async function open(
  command: Extract<MediaNetworkCommand, { type: "open" }>,
): Promise<void> {
  if (requests.has(command.id) || requests.size >= MEDIA_NETWORK_MAX_REQUESTS) {
    networkScope.postMessage({ type: "error", id: command.id });
    return;
  }
  const request: RequestState = {
    controller: new AbortController(),
    reading: false,
    timer: setTimeout(() => fail(command.id), MEDIA_NETWORK_TIMEOUT_MS),
  };
  requests.set(command.id, request);
  try {
    const response = await fetch(mediaNetworkUrl(command.url), {
      headers: mediaNetworkHeaders({ headers: command.headers }),
      credentials: "same-origin",
      mode: "cors",
      signal: request.controller.signal,
    });
    if (requests.get(command.id) !== request) return;
    if (!response.body) throw new Error("Missing media body.");
    request.reader = response.body.getReader();
    touch(command.id, request);
    networkScope.postMessage({
      type: "headers",
      id: command.id,
      url: response.url,
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
    });
  } catch {
    fail(command.id);
  }
}
async function pull(id: number): Promise<void> {
  const request = requests.get(id);
  if (!request?.reader || request.reading) return;
  request.reading = true;
  touch(id, request);
  try {
    const result = request.remainder
      ? { value: request.remainder, done: false }
      : await request.reader.read();
    if (requests.get(id) !== request) return;
    if (result.done) {
      cancel(id);
      networkScope.postMessage({ type: "complete", id });
      return;
    }
    const value = result.value!;
    const chunk = value.slice(0, MEDIA_NETWORK_CHUNK_BYTES);
    request.remainder =
      value.byteLength > chunk.byteLength
        ? value.subarray(chunk.byteLength)
        : undefined;
    request.reading = false;
    touch(id, request);
    networkScope.postMessage({ type: "chunk", id, data: chunk.buffer }, [
      chunk.buffer,
    ]);
  } catch {
    fail(id);
  }
}
networkScope.addEventListener("message", ({ data }) => {
  if (!data || !Number.isSafeInteger(data.id) || data.id < 1) return;
  if (data.type === "open") void open(data);
  else if (data.type === "pull") void pull(data.id);
  else if (data.type === "cancel") cancel(data.id);
});
networkScope.postMessage({
  type: "ready",
  protocol: MEDIA_NETWORK_PROTOCOL,
  controller: networkScope.navigator.serviceWorker?.controller?.scriptURL,
});
