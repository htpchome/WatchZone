import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "vite";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

// Independently bundled: opening integration settings never loads the card.
export default defineConfig({
  plugins: [
    {
      name: "isolated-administration-graph",
      generateBundle(_options, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== "chunk") continue;
          for (const id of Object.keys(chunk.modules)) {
            if (
              /\/src\/(?:card|editor|stage|providers)\//u.test(id) ||
              /\/src\/features\/(?!administration\/)/u.test(id) ||
              /\/src\/core\/(?:media-|diagnostics\.ts$)/u.test(id)
            ) {
              this.error(
                `Administration must not load card or media modules: ${id}`,
              );
            }
          }
        }
      },
    },
  ],
  define: {
    __APP_BUILD__: JSON.stringify(
      process.env.GITHUB_SHA?.slice(0, 7) ?? "local00",
    ),
    __APP_VERSION__: JSON.stringify(packageJson.version),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    emptyOutDir: false,
    manifest: ".vite/administration-manifest.json",
    outDir: resolve(import.meta.dirname, "../dist/frontend"),
    minify: "terser",
    lib: {
      entry: resolve(
        import.meta.dirname,
        "src/features/administration/index.ts",
      ),
      formats: ["es"],
      fileName: () => "administration.js",
    },
    rollupOptions: {
      output: { chunkFileNames: "assets/admin-[name]-[hash].js" },
    },
  },
});
