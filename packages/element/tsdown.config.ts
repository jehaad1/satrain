import { defineConfig, type Rolldown } from "tsdown";

/**
 * The bundler leaves `import "./x.js"` behind for a chunk nothing here uses any more, and the page downloads it at once.
 * Our own packages have no side effects (their `package.json` says so), so for them that line does nothing: take it out.
 */
const noIdleImports: Rolldown.Plugin = {
  name: "no-idle-imports",
  generateBundle(_options, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== "chunk") continue;
      chunk.code = chunk.code.replace(/\bimport"\.\/([^"]+)";?/g, (line, file: string) => {
        const other = bundle[file];
        const ours =
          other?.type === "chunk" && other.moduleIds.every((id) => !id.includes("node_modules"));
        return ours ? "" : line;
      });
    }
  },
};

/** Hints for a bundler that reads these files. None does: a page loads them as they are. */
const noHints: Rolldown.Plugin = {
  name: "no-hints",
  generateBundle(_options, bundle) {
    for (const chunk of Object.values(bundle))
      if (chunk.type === "chunk") chunk.code = chunk.code.replaceAll("/* @__PURE__ */ ", "");
  },
};

/**
 * Fetched when they are needed, though the index of `core` names them too, which makes them look like first files. One that
 * is missing here shows in `npm run size` (`element`).
 */
const LATE =
  /core[\\/]dist[\\/](?:placement|builders|paste[\\/](?:clean|plan|detect|types)|uploads[\\/](?:sniff|filename|transport)|internal[\\/]mark-scan|i18n[\\/](?:more|locales[\\/](?:en|ar)\.js)|editor[\\/]one-step|features[\\/](?:inline[\\/](?:emoji-data|date-parse)|media[\\/]audio-player|tag[\\/]scan))\b/;

const importsOf = (code: string): string[] =>
  [...code.matchAll(/\b(?:from|import)"\.\/([^"]+)"/g)].map((m) => m[1] ?? "");

/**
 * A browser learns what a file needs only once it has the file, so a chain of five small files is five waits in a row, and
 * a menu came seconds late on a slow line. Each file names everything below it: whatever is asked for is there after two.
 */
const flatImports: Rolldown.Plugin = {
  name: "flat-imports",
  generateBundle(_options, bundle) {
    const chunks = Object.values(bundle).filter((part) => part.type === "chunk");
    const direct = new Map(chunks.map((c) => [c.fileName, importsOf(c.code)]));
    const below = (file: string, seen = new Set<string>()): Set<string> => {
      for (const next of direct.get(file) ?? []) if (!seen.has(next)) below(next, seen.add(next));
      return seen;
    };
    const first = new Set(chunks.filter((c) => c.isEntry).flatMap((c) => [...below(c.fileName)]));
    for (const chunk of chunks) {
      const own = direct.get(chunk.fileName) ?? [];
      const deep = [...below(chunk.fileName)].filter(
        (file) =>
          file !== chunk.fileName && !own.includes(file) && (chunk.isEntry || !first.has(file)),
      );
      // Last, so nothing runs in another order than before.
      if (deep.length > 0) chunk.code += `\n${deep.map((file) => `import"./${file}";`).join("")}`;
    }
  },
};

export default defineConfig([
  {
    entry: ["src/index.ts", "src/mount.tsx"],
    format: "esm",
    dts: true,
    platform: "neutral",
    clean: true,
    sourcemap: true,
    treeshake: true,
  },
  {
    // One folder a page without a build tool can load with <script type="module">: everything is inside, React too.
    entry: { satrain: "src/index.ts" },
    outDir: "dist/standalone",
    format: "esm",
    dts: false,
    platform: "browser",
    clean: false,
    minify: true,
    treeshake: true,
    plugins: [noIdleImports, noHints, flatImports],
    deps: { alwaysBundle: [/.*/], onlyBundle: false },
    define: { "process.env.NODE_ENV": '"production"' },
    // What every page needs is one file, not forty: a plain host serves six at a time.
    outputOptions: {
      codeSplitting: {
        includeDependenciesRecursively: false,
        groups: [{ name: "start", tags: ["$initial"], test: (id: string) => !LATE.test(id) }],
      },
    },
  },
]);
