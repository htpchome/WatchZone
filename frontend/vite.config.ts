import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "vite";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig(({ mode }) => ({
  define: {
    __APP_BUILD__: JSON.stringify(
      process.env.GITHUB_SHA?.slice(0, 7) ?? "local00",
    ),
    __APP_VERSION__: JSON.stringify(packageJson.version),
    "process.env.NODE_ENV": JSON.stringify(
      mode === "production" ? "production" : "development",
    ),
  },
  build: {
    emptyOutDir: true,
    manifest: true,
    minify: "terser",
    terserOptions: { compress: { passes: 2 } },
    outDir: resolve(import.meta.dirname, "../dist/frontend"),
    lib: {
      entry: resolve(import.meta.dirname, "src/main.ts"),
      formats: ["es"],
      fileName: "camera-optics",
    },
    rollupOptions: {
      output: {
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
        manualChunks(id) {
          if (
            /\/node_modules\/(?:lit\/(?:directives\/repeat|static-html)|lit-html\/(?:directives\/repeat|static))\.js$/u.test(
              id,
            )
          )
            return "core-runtime";
          if (
            /\/src\/(?:core\/(?:client-profile|home-assistant|live-startup-diagnostics|media-connection-error|plain-text|responsive-widths)|styles\/responsive-widths|ui\/toast\/manager)\.ts$/u.test(
              id,
            )
          )
            return "core-runtime";
        },
      },
    },
  },
}));
