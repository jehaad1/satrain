import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Probe app config: the real consumer path (built `dist` of each package), optionally from source with `SRC=1`. */
const src = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: process.env["SRC"]
    ? {
        alias: {
          "@satrain/shadow": src("../../packages/shadow/src/index.ts"),
          "@satrain/core/lean": src("../../packages/core/src/lean.ts"),
          "@satrain/core/profiles": src("../../packages/core/src/profiles.ts"),
          "@satrain/core/engine": src("../../packages/core/src/engine.ts"),
          "@satrain/core": src("../../packages/core/src/index.ts"),
          "@satrain/react/profiles": src("../../packages/react/src/profiles.tsx"),
          "@satrain/react": src("../../packages/react/src/index.ts"),
        },
      }
    : {},
  logLevel: "silent",
  build: { outDir: "dist", emptyOutDir: true, write: false },
});
