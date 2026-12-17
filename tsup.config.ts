import { readFileSync } from "node:fs";
import { defineConfig, type Options } from "tsup";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

const common: Options = {
  format: ["esm", "cjs"],
  dts: true,
  target: "es2019",
  platform: "browser",
  sourcemap: false,
  minify: false,
  // No rollup treeshake pass: it drops the "use client" banner (esbuild
  // already removes dead code).
  treeshake: false,
  // One core module per format: react/next import "cookiepilot" itself, so
  // its loader state is never duplicated inside the subpath bundles.
  external: ["cookiepilot", "cookiepilot/react", "react", "react-dom", "next"],
  define: { __SDK_VERSION__: JSON.stringify(version) },
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
};

export default defineConfig([
  { ...common, entry: { index: "src/index.ts" }, clean: true },
  // esbuild drops module directives when bundling; React needs this one so
  // the App Router treats the hooks and the Provider as client code.
  { ...common, entry: { react: "src/react.tsx" }, banner: { js: '"use client";' } },
  // Server-renderable: no "use client" (CookiePilotHead/Script render in <head>).
  { ...common, entry: { next: "src/next.tsx" } },
]);
