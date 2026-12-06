import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const frontend = resolve(root, "dist/frontend");
const manifest = JSON.parse(
  await readFile(resolve(frontend, ".vite/manifest.json"), "utf8"),
);
const entry = manifest["src/main.ts"];
const editor = manifest["src/editor/camera-optics-card-editor.ts"];
const cameraCapability = manifest["src/editor/camera-capability.controller.ts"];
const sortableList = manifest["src/ui/sortable-list/index.ts"];
const toastRegion = manifest["src/ui/toast/region.ts"];
const camera = manifest["src/stage/modules/camera/index.ts"];
const provider = manifest["src/providers/home-assistant/live/index.ts"];
const webRtcAdapter = manifest["src/providers/home-assistant/live/webrtc.ts"];
const hlsAdapter = manifest["src/providers/home-assistant/live/hls.ts"];
const mediaNetworkManifest = JSON.parse(
  await readFile(resolve(frontend, ".vite/media-network-manifest.json"), "utf8"),
);
for (const name of ["isolation", "network"]) {
  const worker = mediaNetworkManifest[
    `src/features/media-viewer/hls-network/${name}.worker.ts`
  ];
  if (!worker?.isEntry || worker.file !== `media-network/${name}-worker.js`) {
    throw new Error(`Missing scoped media-network ${name} worker`);
  }
}
for (const asset of Object.values(mediaNetworkManifest)) {
  if (!asset.file.startsWith("media-network/")) {
    throw new Error("Media-network workers must remain inside their own scope");
  }
  await stat(resolve(frontend, asset.file));
}
const isolationWorker = await readFile(
  resolve(frontend, "media-network/isolation-worker.js"),
  "utf8",
);
if (/\bfetch\s*\(|respondWith|["']fetch["']/u.test(isolationWorker)) {
  throw new Error("The media-network isolation worker must not intercept fetches");
}

if (!entry?.isEntry || entry.file !== "camera-optics.js") {
  throw new Error("Vite manifest is missing the stable CameraOptics entry");
}
for (const [name, asset] of Object.entries({
  editor,
  cameraCapability,
  sortableList,
  toastRegion,
  camera,
  provider,
  webRtcAdapter,
  hlsAdapter,
})) {
  if (!asset?.isDynamicEntry) {
    throw new Error(`The ${name} must remain a dynamic entry`);
  }
}

for (const asset of Object.values(manifest)) {
  await stat(resolve(frontend, asset.file));
  if (asset.file.endsWith(".js")) {
    const source = await readFile(resolve(frontend, asset.file), "utf8");
    if (/\bprocess(?:\.|\[)/u.test(source)) {
      throw new Error(
        `Browser bundle contains an unresolved Node process global: ${asset.file}`,
      );
    }
  }
}

const collectEagerGraph = (source, graph = new Set()) => {
  if (graph.has(source)) {
    return graph;
  }
  graph.add(source);
  for (const imported of manifest[source]?.imports ?? []) {
    collectEagerGraph(imported, graph);
  }
  return graph;
};

const eagerGraph = collectEagerGraph(entry.src);
for (const [name, asset] of Object.entries({
  editor,
  cameraCapability,
  sortableList,
  toastRegion,
  camera,
  provider,
  webRtcAdapter,
  hlsAdapter,
})) {
  if (eagerGraph.has(asset.src)) {
    throw new Error(`The ${name} was included in the eager import graph`);
  }
}

const eagerGzipBytes = (
  await Promise.all(
    [...eagerGraph].map(
      async (source) =>
        gzipSync(await readFile(resolve(frontend, manifest[source].file)))
          .byteLength,
    ),
  )
).reduce((total, size) => total + size, 0);
const eagerGzipBudgetKiB = 50;
const eagerGzipBudgetBytes = eagerGzipBudgetKiB * 1024;
if (eagerGzipBytes > eagerGzipBudgetBytes) {
  throw new Error(
    `Eager graph exceeds the ${eagerGzipBudgetBytes}-byte (${eagerGzipBudgetKiB} KiB) release budget: ${eagerGzipBytes} bytes`,
  );
}

const editorGzipBytes = gzipSync(
  await readFile(resolve(frontend, editor.file)),
).byteLength;
const editorGzipBudgetKiB = 20;
const editorGzipBudgetBytes = editorGzipBudgetKiB * 1024;
const editorGzipSafetyMarginBytes = 512;
const editorGzipValidationLimitBytes =
  editorGzipBudgetBytes - editorGzipSafetyMarginBytes;
if (editorGzipBytes > editorGzipValidationLimitBytes) {
  throw new Error(
    `Lazy editor entry exceeds the ${editorGzipValidationLimitBytes}-byte validation limit (${editorGzipSafetyMarginBytes}-byte safety margin below the ${editorGzipBudgetKiB} KiB release budget): ${editorGzipBytes} bytes`,
  );
}

console.log(
  `Validated lazy editor (${editorGzipBytes} bytes gzip), sortable list, toast region, camera module, provider, and WebRTC/HLS adapters; eager graph is ${eagerGzipBytes} bytes gzip.`,
);
