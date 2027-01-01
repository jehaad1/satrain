import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Finding, read, rel } from "../finding.ts";

type Catalogue = Readonly<Record<string, string>>;

/** Modules `<Editor>` loads with its first paint. What they import statically comes along; `import()` does not. */
const FIRST_LOAD = [
  "packages/core/src/editor/create-editor.ts",
  "packages/core/src/features/index.ts",
  "packages/core/src/services.ts",
  "packages/react/src/full.tsx",
];
const LOCALES = "packages/core/src/i18n/locales";
/** What the entry exports as it is: a host may render these without any of the lazy parts. */
const EXPORTED = ["packages/react/src/shared.ts"];

/** Every module reached from `roots` through static imports and re-exports (types and `import()` do not count). */
export function staticGraph(root: string, roots: readonly string[]): Map<string, string> {
  const seen = new Map<string, string>();
  const queue = roots.map((r) => join(root, r));
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file) || !existsSync(file)) continue;
    const source = read(file);
    seen.set(file, source);
    for (const m of source.matchAll(/^(import|export)\s+(?!type\b)([^;]*?)from\s+"(\.[^"]+)"/gms)) {
      const names = /^\{([\s\S]*)\}\s*$/.exec((m[2] ?? "").trim())?.[1];
      const typesOnly = names
        ?.split(",")
        .map((n) => n.trim())
        .filter(Boolean)
        .every((n) => n.startsWith("type "));
      if (typesOnly) continue;
      queue.push(join(dirname(file), m[3] ?? ""));
    }
  }
  return seen;
}

/**
 * Message keys a source file names: `"block.toc"`, and every key of a group it completes itself (`` `limit.${kind}` ``)
 * but those that a line beside it rules out: `// never-here: block.failed block.reload (why)`.
 */
export function keysIn(source: string, keys: readonly string[]): string[] {
  const groups = [...source.matchAll(/`([\w.]+\.)\$\{/g)].map((m) => m[1] ?? "");
  const never = new Set(
    [...source.matchAll(/\/\/ never-here: ([^(\n]+)/g)].flatMap((m) =>
      (m[1] ?? "").trim().split(/\s+/),
    ),
  );
  return keys.filter(
    (k) => source.includes(`"${k}"`) || (!never.has(k) && groups.some((g) => k.startsWith(g))),
  );
}

/**
 * The messages that load with the editor (`en-first.ts`) or with its larger blocks (`en-blocks.ts`) are exactly those its first paint can show. The others arrive
 * with the lazy parts, which wait for them; a part that is exported as it is asks for them with `withAllMessages()`.
 */
export async function checkFirstMessages(root: string): Promise<Finding[]> {
  const load = async (file: string): Promise<Record<string, Catalogue>> =>
    (await import(pathToFileURL(join(root, LOCALES, file)).href)) as Record<string, Catalogue>;
  const blocks = existsSync(join(root, LOCALES, "en-blocks.ts")) ? await load("en-blocks.ts") : {};
  const first = { ...(await load("en-first.ts"))["enFirst"], ...blocks["enBlocks"] };
  const all = (await load("en.ts"))["en"] ?? {};
  const keys = Object.keys(all);
  const findings: Finding[] = [];
  const used = new Set<string>();
  const graph = staticGraph(root, FIRST_LOAD);
  for (const [file, source] of graph) {
    if (file.includes("/i18n/") || source.includes("withAllMessages(")) continue;
    for (const key of keysIn(source, keys)) {
      used.add(key);
      if (!(key in first))
        findings.push({
          check: "first-messages",
          file: rel(root, file),
          line: 1,
          message: `"${key}" is shown before the lazy messages are here: move it to en-first.ts and ar-first.ts (en-blocks.ts and ar-blocks.ts for a larger block)`,
          severity: "error",
        });
    }
  }
  for (const key of Object.keys(first))
    if (!used.has(key))
      findings.push({
        check: "first-messages",
        file: "packages/core/src/i18n/locales/en-first.ts",
        line: 1,
        message: `"${key}" is not part of the first load: move it to en.ts and ar.ts`,
        severity: "error",
      });
  for (const [file, source] of staticGraph(root, EXPORTED)) {
    if (graph.has(file) || file.includes("/i18n/") || source.includes("withAllMessages(")) continue;
    const missing = keysIn(source, keys).find((k) => !(k in first));
    if (missing)
      findings.push({
        check: "first-messages",
        file: rel(root, file),
        line: 1,
        message: `shows "${missing}", which is not in the first load: call withAllMessages(editor.t)`,
        severity: "error",
      });
  }
  return findings;
}
