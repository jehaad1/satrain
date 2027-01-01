import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));

export default defineConfig({
  plugins: [
    {
      // The stylesheet as text is a build product of `@satrain/styles`; the tests need any text.
      name: "styles-text",
      resolveId: (id) => (id.startsWith("@satrain/styles/text/") ? `\0${id}` : null),
      load: (id) =>
        id.startsWith("\0@satrain/styles/text/")
          ? `export const ${id.endsWith("first") ? "firstCss" : "laterCss"} = ${JSON.stringify(readFileSync(src("styles/src/base.css"), "utf8"))};`
          : null,
    },
  ],
  resolve: {
    alias: {
      "@satrain/core/lean": src("core/src/lean.ts"),
      "@satrain/core/profiles": src("core/src/profiles.ts"),
      "@satrain/core/engine": src("core/src/engine.ts"),
      "@satrain/core": src("core/src/index.ts"),
      "@satrain/react/plain": src("react/src/plain.ts"),
      "@satrain/react": src("react/src/index.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
  },
});
