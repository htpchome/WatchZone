// Deliberately no fetch handler: worker clients in this narrow scope use the network.
// This registration must never replace or unregister Home Assistant's root worker.
const isolationScope = globalThis as unknown as {
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(
    type: string,
    listener: (event: { waitUntil(work: Promise<void>): void }) => void,
  ): void;
};
isolationScope.addEventListener("install", (event) =>
  event.waitUntil(isolationScope.skipWaiting()),
);
isolationScope.addEventListener("activate", (event) =>
  event.waitUntil(isolationScope.clients.claim()),
);
