import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { defineConfig } from "vite";

const packageJson = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
) as { version: string };

export default defineConfig(({ mode }) => ({
  plugins: [
    {
      name: "final-browser-annotations",
      apply: "build",
      renderChunk: {
        order: "post",
        handler(code) {
          // These are final browser assets. Keep license comments and source
          // positions, but omit compiler-only hints after all optimization.
          const output = code.replace(/\/\* @__PURE__ \*\//g, (annotation) =>
            " ".repeat(annotation.length),
          );
          return output === code ? null : { code: output, map: null };
        },
      },
    },
    {
      name: "independent-administration-entry",
      generateBundle(_options, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (
            chunk.type === "chunk" &&
            Object.keys(chunk.modules).some((id) =>
              /\/src\/(?:features|locales)\/administration\//u.test(id),
            )
          )
            this.error(
              "Administration must remain outside the card loading graph",
            );
        }
      },
    },
  ],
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
    terserOptions: { ecma: 2022, compress: { passes: 5, hoist_funs: true } },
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
          if (/\/src\/main\.ts$/u.test(id)) return "core-runtime";
          if (/\/src\/core\/diagnostics\.ts$/u.test(id)) return "diagnostics";
          if (
            /\/node_modules\/(?:lit\/(?:directives\/repeat|static-html)|lit-html\/(?:directives\/repeat|static))\.js$/u.test(
              id,
            )
          )
            return "core-runtime";
          // Consolidate already-eager foundations; feature and provider entries stay lazy.
          if (
            /\/src\/(?:core\/(?:config|stage|localization|theme-profile|client-profile|home-assistant|live-startup-diagnostics|media-connection-error|plain-text|responsive-widths)|stage\/(?:layout|layout-runtime|layout-runtime.styles)|styles\/(?:responsive-widths|theme-tokens|camera-overlay-geometry.styles)|ui\/toast\/manager)\.ts$/u.test(
              id,
            )
          )
            return "core-runtime";
        },
      },
    },
  },
}));
