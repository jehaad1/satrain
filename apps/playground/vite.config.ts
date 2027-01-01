import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `virtual:satrain-flat.css` for the host-CSS fixtures: built on the fly from the sources (no dist needed).
const flatCss = {
  name: "satrain-flat-css",
  resolveId: (id: string) =>
    id === "virtual:satrain-flat.css"
      ? "\0satrain.flat.css"
      : id === "virtual:satrain-css-text"
        ? "\0satrain-css-text.js"
        : id === "virtual:satrain-layered.css"
          ? "\0satrain-layered.css"
          : id === "virtual:satrain-styles-text"
            ? "\0satrain-styles-text.js"
            : id === "virtual:satrain-styles-first" || id === "virtual:satrain-styles-later"
              ? `\0${id.slice("virtual:".length)}.js`
              : null,
  async load(this: { addWatchFile(file: string): void }, id: string) {
    if (!id.startsWith("\0satrain")) return null;
    const readPart = (name: string): string => {
      const file = fileURLToPath(new URL(`../../packages/styles/src/${name}`, import.meta.url));
      this.addWatchFile(file); // an edited part reloads every page that imports the whole sheet
      return readFileSync(file, "utf8");
    };
    const css = readParts().map(readPart).join("\n");
    const guard = readPart("guard.css");
    const bare = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "");
    // `@satrain/styles/satrain.css` (the one-stylesheet import of a real app) straight from the sources.
    if (id === "\0satrain-layered.css") return `${css}\n${guard}`;
    // The same as a string (for `<Editor shadow>`; Vite's `?inline` cannot go through the alias).
    if (id === "\0satrain-css-text.js") return `export default ${JSON.stringify(css)};`;
    const { flatten, flattenRules } = (await import(
      fileURLToPath(new URL("../../packages/styles/scripts/flatten.mjs", import.meta.url))
    )) as { flatten(css: string, guard: string): string; flattenRules(css: string): string };
    // The two pieces `@satrain/element` loads, cut where the build cuts them.
    if (id === "\0satrain-styles-first.js" || id === "\0satrain-styles-later.js") {
      const cut = readParts().indexOf("palette.css");
      const piece = (parts: string[]): string => bare(parts.map(readPart).join("\n"));
      return id.includes("first")
        ? `export const firstCss = ${JSON.stringify(flatten(piece(readParts().slice(0, cut)), bare(guard)))};`
        : `export const laterCss = ${JSON.stringify(flattenRules(piece(readParts().slice(cut))))};`;
    }
    const flat = flatten(bare(css), bare(guard));
    // `@satrain/styles/text`, both sheets as text.
    if (id === "\0satrain-styles-text.js")
      return `export const css = ${JSON.stringify(`${css}\n${guard}`)};\nexport const flatCss = ${JSON.stringify(flat)};\nexport const editorCss = flatCss;`;
    return flat;
  },
};
// The page around an editor that follows the system is dark with it: a phone shows it behind its clock and past the ends.
const pageColor = {
  name: "page-color",
  transformIndexHtml: () => [
    {
      tag: "style",
      children: `@media (prefers-color-scheme: dark) {
  html:not(:has([data-satrain-theme~="light"])) { color-scheme: dark; background: #161719; }
  html:has(.pg-shell:not([data-satrain-theme])) { background: #1d1e20; }
}`,
    },
  ],
};
function readParts(): string[] {
  const script = readFileSync(
    fileURLToPath(new URL("../../packages/styles/scripts/build-css.mjs", import.meta.url)),
    "utf8",
  );
  const list = /const parts = \[([\s\S]*?)\];/.exec(script)?.[1] ?? "";
  return [...list.matchAll(/"([^"]+\.css)"/g)].map((m) => m[1] as string);
}

const pkg = (name: string) => fileURLToPath(new URL(`../../packages/${name}/src`, import.meta.url));

export default defineConfig({
  plugins: [flatCss, pageColor, react()],
  // What the pages fetch late (databases, sheets, menus) is translated when the server starts, not under the first
  // person or test that asks for it: at a busy moment that took longer than anyone waits.
  server: {
    warmup: {
      clientFiles: ["../../packages/{core,react,database,element,ai,collab}/src/**/*.{ts,tsx}"],
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        perf: fileURLToPath(new URL("./perf.html", import.meta.url)),
        collab: fileURLToPath(new URL("./collab.html", import.meta.url)),
        rooms: fileURLToPath(new URL("./rooms.html", import.meta.url)),
        ai: fileURLToPath(new URL("./ai.html", import.meta.url)),
        database: fileURLToPath(new URL("./database.html", import.meta.url)),
        mobile: fileURLToPath(new URL("./mobile.html", import.meta.url)),
        expo: fileURLToPath(new URL("./expo.html", import.meta.url)),
        hostcss: fileURLToPath(new URL("./hostcss.html", import.meta.url)),
        export: fileURLToPath(new URL("./export.html", import.meta.url)),
        workspace: fileURLToPath(new URL("./workspace.html", import.meta.url)),
        chat: fileURLToPath(new URL("./chat.html", import.meta.url)),
        lazy: fileURLToPath(new URL("./lazy.html", import.meta.url)),
        look: fileURLToPath(new URL("./look.html", import.meta.url)),
        themes: fileURLToPath(new URL("./themes.html", import.meta.url)),
        nested: fileURLToPath(new URL("./nested.html", import.meta.url)),
        primitives: fileURLToPath(new URL("./primitives.html", import.meta.url)),
        compliance: fileURLToPath(new URL("./compliance.html", import.meta.url)),
        versions: fileURLToPath(new URL("./versions.html", import.meta.url)),
        customize: fileURLToPath(new URL("./customize.html", import.meta.url)),
        geometry: fileURLToPath(new URL("./geometry.html", import.meta.url)),
        shadow: fileURLToPath(new URL("./shadow.html", import.meta.url)),
        bare: fileURLToPath(new URL("./bare.html", import.meta.url)),
        element: fileURLToPath(new URL("./element.html", import.meta.url)),
      },
    },
  },
  resolve: {
    alias: [
      { find: /^@satrain\/core\/lean$/, replacement: `${pkg("core")}/lean.ts` },
      { find: /^@satrain\/core\/profiles$/, replacement: `${pkg("core")}/profiles.ts` },
      { find: /^@satrain\/core\/engine$/, replacement: `${pkg("core")}/engine.ts` },
      { find: /^@satrain\/core$/, replacement: `${pkg("core")}/index.ts` },
      { find: /^@satrain\/ai$/, replacement: `${pkg("ai")}/index.ts` },
      { find: /^@satrain\/database$/, replacement: `${pkg("database")}/index.ts` },
      { find: /^@satrain\/locales$/, replacement: `${pkg("locales")}/index.ts` },
      { find: /^@satrain\/collab$/, replacement: `${pkg("collab")}/index.ts` },
      { find: /^@satrain\/export$/, replacement: `${pkg("export")}/index.ts` },
      { find: /^@satrain\/expo\/dom$/, replacement: `${pkg("expo")}/dom.tsx` },
      { find: /^@satrain\/expo$/, replacement: `${pkg("expo")}/index.ts` },
      { find: /^@satrain\/react\/lean$/, replacement: `${pkg("react")}/lean.ts` },
      { find: /^@satrain\/react\/profiles$/, replacement: `${pkg("react")}/profiles.tsx` },
      { find: /^@satrain\/react\/ssr$/, replacement: `${pkg("react")}/ssr.ts` },
      { find: /^@satrain\/react\/plain$/, replacement: `${pkg("react")}/plain.ts` },
      { find: /^@satrain\/react$/, replacement: `${pkg("react")}/index.ts` },
      { find: /^@satrain\/element$/, replacement: `${pkg("element")}/index.ts` },
      { find: /^@satrain\/styles\/text\/first$/, replacement: "virtual:satrain-styles-first" },
      { find: /^@satrain\/styles\/text\/later$/, replacement: "virtual:satrain-styles-later" },
      { find: /^@satrain\/styles\/text$/, replacement: "virtual:satrain-styles-text" },
      { find: /^@satrain\/styles\/satrain\.css$/, replacement: "virtual:satrain-layered.css" },
      { find: /^@satrain\/styles\/(.*\.css)$/, replacement: `${pkg("styles")}/$1` },
    ],
  },
});
