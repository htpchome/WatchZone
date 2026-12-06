import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "vite";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

// Workers have their own graph: sharing the card's UI chunks would execute DOM
// initialization in a worker realm. Both scripts stay below their exact scope.
export default defineConfig({
  define: {
    __APP_BUILD__: JSON.stringify(
      process.env.GITHUB_SHA?.slice(0, 7) ?? "local00",
    ),
    __APP_VERSION__: JSON.stringify(packageJson.version),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    emptyOutDir: false,
    manifest: ".vite/media-network-manifest.json",
    outDir: resolve(import.meta.dirname, "../dist/frontend"),
    minify: "terser",
    lib: {
      entry: {
        "isolation-worker": resolve(
          import.meta.dirname,
          "src/features/media-viewer/hls-network/isolation.worker.ts",
        ),
        "network-worker": resolve(
          import.meta.dirname,
          "src/features/media-viewer/hls-network/network.worker.ts",
        ),
      },
      formats: ["es"],
      fileName: (_format, entryName) => `media-network/${entryName}.js`,
    },
    rollupOptions: {
      output: { chunkFileNames: "media-network/[name]-[hash].js" },
    },
  },
});
