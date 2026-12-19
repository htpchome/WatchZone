import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "vite";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

// Home Assistant starts this entry before loading the Lovelace card resources.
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
    manifest: ".vite/dashboard-navbar-manifest.json",
    outDir: resolve(import.meta.dirname, "../dist/frontend"),
    minify: "terser",
    lib: {
      entry: resolve(
        import.meta.dirname,
        "src/features/dashboard-navbar/startup.ts",
      ),
      formats: ["es"],
      fileName: () => "dashboard-navbar.js",
    },
    rollupOptions: {
      output: { chunkFileNames: "assets/admin-[name]-[hash].js" },
    },
  },
});
