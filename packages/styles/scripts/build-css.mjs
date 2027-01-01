// Concatenate the layered sources into dist/satrain.css (one cacheable file) and ship each part too.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { flatten, flattenRules } from "./flatten.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "src");
const out = join(root, "dist");
// One order everywhere: the text, then the controls every surface shares (ui, overlays), then what builds on them. Most
// rules have no specificity, so a later part wins.
const parts = [
  "layers.css",
  "tokens.css",
  "palette.generated.css",
  "base.css",
  "icons.css",
  "content.css",
  "placeholder.css",
  "code.css",
  "text-styles.css",
  "blocks.css",
  "toggle.css",
  "columns.css",
  "math.css",
  "island.css",
  "media.css",
  "media-states.css",
  "media-player.css",
  "embed.css",
  "references.css",
  "scroll-edges.css",
  "presence.css",
  "interaction.css",
  "selected.css",
  "drag.css",
  "table-tools.css",
  "ui.css",
  "overlays.css",
  "block-tools.css",
  "mobile.css",
  "dock.css",
  "print.css",
  "palette.css",
  "together.css",
  "comments.css",
  "chat.css",
  "lazy.css",
  "versions.css",
  "panels.css",
  "ai.css",
  "ai-agent.css",
  "database.css",
  "database-toolbar.css",
  "database-cells.css",
  "database-table.css",
  "database-views.css",
  "database-board.css",
  "database-page.css",
  "database-direct.css",
  "database-tools.css",
  "database-time.css",
  "database-timegrid.css",
  "database-chart.css",
  "forced-colors.css",
  "fields.css",
];
const splits = {
  "content.css": ["placeholder.css", "code.css", "text-styles.css", "print.css"],
  "blocks.css": ["toggle.css", "math.css", "columns.css"],
  "ui.css": ["overlays.css", "forced-colors.css", "fields.css"],
  "interaction.css": ["selected.css", "table-tools.css"],
  "media.css": ["media-states.css"],
  "ai.css": ["ai-agent.css"],
  "database.css": ["database-toolbar.css", "database-cells.css"],
  "database-time.css": ["database-timegrid.css"],
  "database-views.css": ["database-table.css", "database-page.css"],
  "database-direct.css": ["database-tools.css"],
  "database-chart.css": ["database-board.css"],
};
mkdirSync(out, { recursive: true });
const banner =
  "/*! @satrain/styles — MIT. Layers: satrain.tokens < satrain.base < satrain.content < satrain.ui < satrain.overrides */\n";
/** Safari knows `user-select` by its old name only: with the new one alone, text is selected under every drag. */
const source = (p) =>
  readFileSync(join(src, p), "utf8")
    .replace(/^\s*-webkit-user-select:[^;]+;\n/gm, "")
    .replace(/^(\s*)user-select:([^;]+);/gm, "$1-webkit-user-select:$2;\n$1user-select:$2;");
const read = (p) =>
  source(p)
    .replace(/\/\*(?!!)[\s\S]*?\*\//g, "")
    .replace(/\n{2,}/g, "\n");
const concat = (list) => list.map(read).join("\n");
const layered = concat(parts);
const guard = read("guard.css");
const css = `${layered}\n${guard}`;
writeFileSync(join(out, "satrain.css"), banner + css);
// Unlayered variant for hosts with unlayered resets (see flatten.mjs).
const flat = flatten(layered, guard);
writeFileSync(
  join(out, "satrain.flat.css"),
  "/*! @satrain/styles flat build — MIT. No cascade layers: import AFTER the host reset. */\n" +
    flat,
);
// The same two as text, for a shadow root or a page without a bundler's `?inline`. No bundler shrinks a string, so the
// line breaks go here.
// `editorCss` leaves out what only the optional packages draw (`database`, `ai`); `database.css` stays, it has the note
// shown in place of a database when that package is not there.
const oneLine = (text) => text.trim().replace(/\s*\n\s*/g, " ");
writeFileSync(
  join(out, "text.js"),
  `/** The stylesheet with cascade layers, as text. */\nexport const css = ${JSON.stringify(oneLine(css))};\n/** The stylesheet without cascade layers, as text. */\nexport const flatCss = ${JSON.stringify(oneLine(flat))};\n/** \`flatCss\` for the editor alone: without the looks of \`@satrain/database\` and \`@satrain/ai\`. */\nexport const editorCss = ${JSON.stringify(oneLine(flatten(concat(parts.filter((p) => !/^(database-|ai)/.test(p))), guard)))};\n`,
);
// The same as `flatCss` in two pieces: what a page with an editor shows at once, and the panels, chat and databases that
// come later. `text/later` goes after `text/first`.
const LATER = parts.indexOf("palette.css");
const pieces = {
  "text-first": ["firstCss", flatten(parts.slice(0, LATER).map(read).join("\n"), guard)],
  "text-later": ["laterCss", flattenRules(parts.slice(LATER).map(read).join("\n"))],
};
for (const [file, [name, text]] of Object.entries(pieces)) {
  const doc = `/** One of the two pieces of the stylesheet without cascade layers. See \`${name === "firstCss" ? "laterCss" : "firstCss"}\`. */`;
  writeFileSync(
    join(out, `${file}.js`),
    `${doc}\nexport const ${name} = ${JSON.stringify(oneLine(text))};\n`,
  );
  writeFileSync(join(out, `${file}.d.ts`), `${doc}\nexport declare const ${name}: string;\n`);
}
writeFileSync(
  join(out, "text.d.ts"),
  "/** The stylesheet with cascade layers (`satrain.css`), as text. */\nexport declare const css: string;\n/** The stylesheet without cascade layers (`satrain.flat.css`), as text. */\nexport declare const flatCss: string;\n/** `flatCss` for the editor alone: without the looks of `@satrain/database` and `@satrain/ai`. */\nexport declare const editorCss: string;\n",
);
for (const p of [...parts, "guard.css"]) writeFileSync(join(out, p), source(p));
// A part a host imports by name keeps every rule it has always had: sources split off for size are joined back on.
for (const [part, more] of Object.entries(splits)) {
  writeFileSync(join(out, part), [part, ...more].map(source).join("\n"));
}
process.stdout.write(
  `satrain.css: ${(Buffer.byteLength(css) / 1024).toFixed(1)} KB (unminified)\n`,
);
