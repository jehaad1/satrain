import { readdirSync } from "node:fs";
import { defineConfig } from "tsdown";

export default defineConfig({
  // One file for each language: a page downloads the ones it names.
  entry: {
    index: "src/index.ts",
    ...Object.fromEntries(
      readdirSync("src/languages").map((file) => [
        file.replace(".ts", ""),
        `src/languages/${file}`,
      ]),
    ),
  },
  format: "esm",
  dts: true,
  platform: "neutral",
  clean: true,
  sourcemap: false,
  treeshake: true,
});
