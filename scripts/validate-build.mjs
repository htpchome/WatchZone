import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(import.meta.dirname, "..");
const frontend = resolve(root, "dist/frontend");
const manifest = JSON.parse(
  await readFile(resolve(frontend, ".vite/manifest.json"), "utf8"),
);
const administrationManifest = JSON.parse(
  await readFile(
    resolve(frontend, ".vite/administration-manifest.json"),
    "utf8",
  ),
);
const administration =
  administrationManifest["src/features/administration/index.ts"];
if (!administration?.isEntry || administration.file !== "administration.js") {
  throw new Error("Missing independent administration entry");
}
for (const asset of Object.values(administrationManifest)) {
  await stat(resolve(frontend, asset.file));
}
if (
  Object.keys(manifest).some((source) => source.includes("/administration/"))
) {
  throw new Error("Administration must not be part of the card loading graph");
}
const administrationEagerFiles = new Set();
const visitAdministration = (source) => {
  const asset = administrationManifest[source];
  if (administrationEagerFiles.has(asset.file)) return;
  administrationEagerFiles.add(asset.file);
  for (const imported of asset.imports ?? []) visitAdministration(imported);
};
visitAdministration(administration.src);
const administrationGzipBytes = (
  await Promise.all(
    [...administrationEagerFiles].map(
      async (file) =>
        gzipSync(await readFile(resolve(frontend, file))).byteLength,
    ),
  )
).reduce((total, size) => total + size, 0);
if (administrationGzipBytes > 32 * 1024) {
  throw new Error(
    `Administration exceeds its independent 32 KiB budget: ${administrationGzipBytes}`,
  );
}
const entry = manifest["src/main.ts"];
const editor = manifest["src/editor/camera-optics-card-editor.ts"];
const cameraCapability = manifest["src/editor/camera-capability.controller.ts"];
const cameraGroups =
  administrationManifest["src/features/administration/camera-groups/index.ts"];
const cameraGroupsPanel =
  administrationManifest["src/features/administration/camera-groups/panel.ts"];
if (
  !cameraGroups?.isDynamicEntry ||
  !cameraGroupsPanel?.isDynamicEntry ||
  administrationEagerFiles.has(cameraGroups.file) ||
  administrationEagerFiles.has(cameraGroupsPanel.file)
) {
  throw new Error(
    "Camera group management must remain lazy within administration",
  );
}
const sortableList = manifest["src/ui/sortable-list/index.ts"];
const toastRegion = manifest["src/ui/toast/region.ts"];
const camera = manifest["src/stage/modules/camera/index.ts"];
const cameraPreview = manifest["src/stage/modules/camera-preview/index.ts"];
const cameraPreviewImplementation =
  manifest["src/stage/modules/camera-preview/preview.ts"];
const cameraSummary = manifest["src/stage/modules/camera-summary/index.ts"];
const cameraSummaryImplementation =
  manifest["src/stage/modules/camera-summary/summary.ts"];
const provider = manifest["src/providers/home-assistant/live/index.ts"];
const webRtcAdapter = manifest["src/providers/home-assistant/live/webrtc.ts"];
const hlsAdapter = manifest["src/providers/home-assistant/live/hls.ts"];
const mediaNetworkManifest = JSON.parse(
  await readFile(
    resolve(frontend, ".vite/media-network-manifest.json"),
    "utf8",
  ),
);
for (const name of ["isolation", "network"]) {
  const worker =
    mediaNetworkManifest[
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
  throw new Error(
    "The media-network isolation worker must not intercept fetches",
  );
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
  cameraPreview,
  cameraPreviewImplementation,
  cameraSummary,
  cameraSummaryImplementation,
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
for (const view of ["hourly", "timeline", "details", "events"]) {
  for (const file of ["index", `recording-${view}`]) {
    const source = `src/stage/modules/recording-${view}/${file}.ts`;
    if (!manifest[source]?.isDynamicEntry || eagerGraph.has(source)) {
      throw new Error(`Recording ${view} must remain independently lazy loaded`);
    }
  }
}
const stageCatalog = Object.entries(manifest).find(
  ([, asset]) => asset.name === "catalog",
);
if (!stageCatalog || eagerGraph.has(stageCatalog[0])) {
  throw new Error(
    "The built-in Stage catalog must remain outside the eager card graph",
  );
}
const diagnosticsChunk = Object.entries(manifest).find(
  ([, asset]) => asset.name === "diagnostics",
);
if (!diagnosticsChunk || eagerGraph.has(diagnosticsChunk[0])) {
  throw new Error(
    "Application diagnostics must remain outside the eager card graph",
  );
}

const diagnosticsGzipBytes = gzipSync(
  await readFile(resolve(frontend, diagnosticsChunk[1].file)),
).byteLength;
if (diagnosticsGzipBytes > 4 * 1024) {
  throw new Error(
    `Lazy diagnostics exceeds its 4 KiB budget: ${diagnosticsGzipBytes}`,
  );
}

for (const [name, asset] of Object.entries({
  editor,
  cameraCapability,
  sortableList,
  toastRegion,
  camera,
  cameraPreview,
  cameraPreviewImplementation,
  cameraSummary,
  cameraSummaryImplementation,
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
async function ownedGzipBytes(assets) {
  return (
    await Promise.all(
      assets.map(
        async (asset) =>
          gzipSync(await readFile(resolve(frontend, asset.file))).byteLength,
      ),
    )
  ).reduce((total, size) => total + size, 0);
}
const groupsGzipBytes = await ownedGzipBytes([cameraGroups, cameraGroupsPanel]);
if (groupsGzipBytes > 8 * 1024) {
  throw new Error(
    `Lazy camera group editor exceeds its 8 KiB owned-code budget: ${groupsGzipBytes}`,
  );
}
const previewGzipBytes = await ownedGzipBytes([
  cameraPreview,
  cameraPreviewImplementation,
]);
if (previewGzipBytes > 8 * 1024) {
  throw new Error(
    `Lazy Preview exceeds its 8 KiB owned-code budget: ${previewGzipBytes}`,
  );
}
const summaryGzipBytes = await ownedGzipBytes([cameraSummary, cameraSummaryImplementation]);
if (summaryGzipBytes > 8 * 1024) {
  throw new Error(
    `Lazy Summary exceeds its 8 KiB owned-code budget: ${summaryGzipBytes}`,
  );
}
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
