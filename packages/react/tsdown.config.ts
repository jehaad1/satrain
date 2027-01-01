import { defineConfig, type Rolldown } from "tsdown";

/**
 * What stands in for the editor until it is there differs between a server and a page. The build tool of the host picks one
 * by the `imports` of our `package.json`; in the sources it is an ordinary file.
 */
const editorBefore: Rolldown.Plugin = {
  name: "editor-before",
  resolveId: (source) =>
    source === "./editor-before.tsx" ? { id: "#editor-before", external: true } : null,
};

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/lean.ts",
    "src/profiles.tsx",
    "src/ssr.ts",
    "src/plain.ts",
    // Both ends of `#editor-before` (package.json).
    "src/components/editor-before.tsx",
    "src/components/editor-before.browser.tsx",
  ],
  plugins: [editorBefore],
  format: "esm",
  dts: true,
  platform: "neutral",
  clean: true,
  sourcemap: true,
  treeshake: true,
  unbundle: true, // one file per module: a consumer drops whole unused components, and the lazy gates split on module boundaries
  // The main entry is a client module (hooks, contexts, effects); `@satrain/react/ssr` stays server-safe.
  banner: (chunk) =>
    ["index.js", "lean.js", "profiles.js"].includes(chunk.fileName) ? '"use client";' : undefined,
});
