/**
 * The words of `@satrain/locales`.
 *
 *   node packages/tools/src/locales.ts source            the English words with the Arabic ones beside them, as JSON
 *   node packages/tools/src/locales.ts check [id ...]    is each language complete and well formed?
 *   node packages/tools/src/locales.ts entries           write one module for each language of `LOCALE_LIST`
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { checkWords, type Words } from "./checks/check-locale-words.ts";

const root = resolve(import.meta.dirname, "../../..");
const load = async (file: string): Promise<Record<string, Words>> =>
  (await import(pathToFileURL(join(root, file)).href)) as Record<string, Words>;

/** Every message of every package in one table. */
export async function allWords(lang: "en" | "ar"): Promise<Words> {
  const core = await load(`packages/core/src/i18n/locales/${lang}.ts`);
  const ai = await load(`packages/ai/src/i18n/${lang}.ts`);
  const database = await load(`packages/database/src/i18n/${lang}.ts`);
  const formula = await load(`packages/database/src/i18n/${lang}-formula.ts`);
  const parts = [
    core[lang],
    ...Object.values(ai),
    ...Object.values(database),
    ...Object.values(formula),
  ];
  return Object.assign({}, ...parts);
}

/** `pt-BR` as the name of an export. */
export const exportName = (id: string): string => id.replace("-", "");

interface Info {
  readonly id: string;
  readonly english: string;
  readonly dir: string;
}

/** The package that the written files take their types from. */
const CORE = "@satrain/core";

/** Write the module of each language, and the table of them that `loadLocale` reads. */
async function writeEntries(): Promise<void> {
  const list = (await import(pathToFileURL(join(root, "packages/locales/src/list.ts")).href)) as {
    readonly LOCALE_LIST: readonly Info[];
  };
  const own = list.LOCALE_LIST.filter(({ id }) => id !== "en" && id !== "ar");
  const dir = join(root, "packages/locales/src/languages");
  mkdirSync(dir, { recursive: true });
  const note = "// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.\n";
  for (const { id, english, dir: way } of own)
    writeFileSync(
      join(dir, `${id}.ts`),
      `${note}import type { LocaleDefinition } from "${CORE}";
import messages from "../messages/${id}.json" with { type: "json" };

/** ${english} (complete; \`beta\` until natively reviewed). */
export const ${exportName(id)}: LocaleDefinition = {
  id: "${id}",
  dir: "${way}",
  messages,
  status: "beta",
};
`,
    );
  writeFileSync(
    join(root, "packages/locales/src/loaders.ts"),
    `${note}import type { LocaleDefinition } from "${CORE}";

/** How each language is fetched: a file of its own, when it is asked for. */
// module-state-ok: immutable lookup, never mutated
export const LOADERS: Readonly<Record<string, () => Promise<LocaleDefinition>>> = {
${own.map(({ id }) => `  "${id}": () => import("./languages/${id}.ts").then((m) => m.${exportName(id)}),`).join("\n")}
};
`,
  );
}

const [command = "check", ...ids] = process.argv.slice(2);
if (import.meta.main) {
  const en = await allWords("en");
  if (command === "entries") await writeEntries();
  else if (command === "source") {
    const ar = await allWords("ar");
    const rows = Object.fromEntries(Object.entries(en).map(([k, v]) => [k, { en: v, ar: ar[k] }]));
    process.stdout.write(`${JSON.stringify(rows, null, 1)}\n`);
  } else {
    const dir = join(root, "packages/locales/src/messages");
    const known = readdirSync(dir).map((f) => f.replace(/\.json$/, ""));
    let bad = 0;
    for (const id of ids.length > 0 ? ids : known) {
      const words = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as Words;
      const problems = checkWords(id, en, words);
      bad += problems.length;
      process.stdout.write(
        `${id}: ${problems.length === 0 ? "ok" : `${problems.length} problems`}\n`,
      );
      for (const p of problems.slice(0, 60)) process.stdout.write(`  ${p}\n`);
    }
    process.exitCode = bad > 0 ? 1 : 0;
  }
}
