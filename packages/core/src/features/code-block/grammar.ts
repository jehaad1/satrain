/** What a piece of code is; each kind has a color of its own (`satrain-code-<kind>`). */
export type CodeKind =
  | "comment"
  | "string"
  | "number"
  | "keyword"
  | "name"
  | "property"
  | "tag"
  | "added"
  | "removed";

/** A colored piece of code: `text.slice(from, to)`. */
export interface CodeToken {
  readonly from: number;
  readonly to: number;
  readonly kind: CodeKind;
}

/** One thing a language has: a sticky pattern, and what it is (`null`: plain, or for the function to say). */
type Rule = readonly [
  pattern: RegExp,
  kind: CodeKind | null | ((word: string, text: string, end: number) => CodeKind | null),
];

const words = (list: string): ReadonlySet<string> => new Set(list.split(" "));

const LINE_SLASH: Rule = [/\/\/[^\n]*/y, "comment"];
const BLOCK_SLASH: Rule = [/\/\*[\s\S]*?(?:\*\/|$)/y, "comment"];
const HASH: Rule = [/(?<![\w$&{])#[^\n]*/y, "comment"];
const DOUBLE: Rule = [/"(?:\\[\s\S]|[^"\\\n])*"?/y, "string"];
const SINGLE: Rule = [/'(?:\\[\s\S]|[^'\\\n])*'?/y, "string"];
const TICK: Rule = [/`(?:\\[\s\S]|[^`\\])*`?/y, "string"];
const TRIPLE: Rule = [/[rbuf]{0,2}("""|''')[\s\S]*?(?:\1|$)/iy, "string"];
const NUMBER: Rule = [
  /(?<![\w$])(?:0[xob][\da-f_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:e[+-]?\d+)?)[a-z%]*/iy,
  "number",
];
const SPACE: Rule = [/\s+/y, null];
const CONSTANTS = words("true false null undefined nil None True False NaN Infinity self this");

/** Words: the language's own, constants, names that are called and names of types. */
const word = (keywords: ReadonlySet<string>, any = false): Rule => [
  /[\p{L}_$@][\p{L}\p{N}_$]*/uy,
  (w, text, end) => {
    if (keywords.has(any ? w.toLowerCase() : w) || w[0] === "@") return "keyword";
    if (CONSTANTS.has(w)) return "number";
    return text[end] === "(" || /^\p{Lu}\p{L}*\p{Ll}/u.test(w) ? "name" : null;
  },
];

const FLOW = "if else for while do switch case default break continue return";
const KLASS =
  "class new static const public private protected void try catch finally throw import super enum interface extends";
const c = (extra: string, ...more: readonly Rule[]): readonly Rule[] => [
  SPACE,
  LINE_SLASH,
  BLOCK_SLASH,
  ...more,
  DOUBLE,
  SINGLE,
  NUMBER,
  word(words(`${FLOW} ${extra}`)),
];

/** A pattern between slashes, where a value can stand (else the slash divides). */
const REGEX: Rule = [
  /(?<=(?:^|[=(,:[!&|?{};+\n>]|return)\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\/[a-z]*/y,
  "string",
];
const JSX: Rule = [/(?<![\w)\]])<\/?[A-Za-z][\w.-]*|<\/?>|(?<=<[\w.-]+[^<>]*)\/>/y, "tag"];
const JS = c(
  `${KLASS} let var function async await yield of in typeof instanceof delete export from as type implements readonly declare namespace abstract satisfies keyof infer get set debugger with`,
  TICK,
  REGEX,
  JSX,
);
const CLIKE = c(
  `${KLASS} int long short char float double bool boolean byte unsigned signed struct union typedef sizeof auto namespace using template typename virtual override final package implements throws abstract synchronized volatile extern inline string var let async await foreach in is as out ref get set internal sealed record where operator delete this val fun when object companion data lateinit by init func guard defer extension protocol weak lazy mutating typealias associatedtype inout some any mixin late required factory function echo use trait match fn unset global goto`,
  [/#\s*(?:include|define|ifdef|ifndef|endif|if|else|pragma|undef)\b[^\n]*/y, "keyword"],
  [/\$\w+/y, "property"],
);
const GO = c(
  "package import func var const type struct interface map chan go defer select range fallthrough goto string int int64 float64 bool byte rune error any make append len",
  TICK,
);
const RUST = [
  [/'[a-z_]+(?!')/y, "property"] as const,
  ...c(
    "fn let mut pub use mod struct enum impl trait match loop in ref move async await dyn where as crate self super unsafe const static type extern str i8 i16 i32 i64 u8 u16 u32 u64 usize isize f32 f64 bool char",
    [/#!?\[[^\]]*\]/y, "keyword"],
  ),
];
const PYTHON: readonly Rule[] = [
  SPACE,
  HASH,
  TRIPLE,
  DOUBLE,
  SINGLE,
  NUMBER,
  word(
    words(
      "def class if elif else for while in not and or is return yield import from as with try except finally raise pass break continue lambda global nonlocal assert del async await match case",
    ),
  ),
];
const RUBY: readonly Rule[] = [
  SPACE,
  HASH,
  DOUBLE,
  SINGLE,
  [/(?<![:\w]):[a-z_]\w*/y, "number"],
  NUMBER,
  word(
    words(
      "def class module end if elsif else unless while until for in do begin rescue ensure raise return yield require require_relative attr_accessor attr_reader and or not then when case super lambda proc puts",
    ),
  ),
];
const SHELL: readonly Rule[] = [
  SPACE,
  HASH,
  DOUBLE,
  SINGLE,
  [/\$(?:\{[^}\n]*\}?|\(|[\w@#?!*$-]+)/y, "number"],
  [/(?<![\w-])--?[A-Za-z][\w-]*/y, "property"],
  [/(?<=(?:^|[\n;|&({]|\bthen|\bdo|\belse|\bsudo)[ \t]*(?:[$>] )?)[\w./-]+(?=\s|$)/y, "name"],
  [/[\w./:@~-]+/y, (w) => (SHELL_WORDS.has(w) ? "keyword" : null)],
];
const SHELL_WORDS = words(
  "if then else elif fi for in do done while until case esac function export local return exit source",
);
const SQL: readonly Rule[] = [
  SPACE,
  [/--[^\n]*/y, "comment"],
  BLOCK_SLASH,
  SINGLE,
  [/"[^"\n]*"?|`[^`\n]*`?/y, "property"],
  NUMBER,
  word(
    words(
      "select from where and or not in is null as join left right inner outer full cross on group by order having limit offset insert into values update set delete create table index view alter add drop column primary key foreign references unique default constraint distinct union all case when then else end with exists between like asc desc returning begin commit rollback int integer text varchar boolean timestamp date numeric serial",
    ),
    true,
  ),
];
const CSS: readonly Rule[] = [
  SPACE,
  BLOCK_SLASH,
  LINE_SLASH,
  DOUBLE,
  SINGLE,
  [/@[\w-]+|!important/y, "keyword"],
  [/--[\w-]+/y, "property"],
  [/(?<=[{;]\s*(?:\/\*[^*]*\*\/\s*)?)[\w-]+(?=\s*:)/y, "property"],
  [/#[\da-f]{3,8}\b(?=[^{]*[;}])/iy, "number"],
  [/[.#][\w-]+/y, "name"],
  NUMBER,
  [/[\w-]+/y, (_w, text, end) => (text[end] === "(" ? "name" : null)],
];
const JSON_RULES: readonly Rule[] = [
  SPACE,
  LINE_SLASH,
  BLOCK_SLASH,
  [/"(?:\\.|[^"\\\n])*"(?=\s*:)/y, "property"],
  DOUBLE,
  SINGLE,
  [/-?\d[\d.]*(?:e[+-]?\d+)?/iy, "number"],
  [/\w+/y, (w) => (CONSTANTS.has(w) ? "number" : "property")],
];
const YAML: readonly Rule[] = [
  [/\n?[ \t]*(?:- +)*[\w./$-]+(?=[ \t]*[:=](?:[ \t]|\n|$))/y, "property"],
  [/\n?\[[^\]\n]*\](?=[ \t]*(?:\n|$))/y, "name"],
  [/\s/y, null],
  HASH,
  DOUBLE,
  SINGLE,
  [
    /[\w./:@~+-]+/y,
    (w) => (/^(?:true|false|null|yes|no|on|off|-?\d[\d.:_-]*)$/i.test(w) ? "number" : null),
  ],
];
const MARKDOWN: readonly Rule[] = [
  [/(?<=^|\n)#{1,6} [^\n]*/y, "keyword"],
  [/(?<=^|\n)(```|~~~)[\s\S]*?(?:\n\1|$)/y, "string"],
  [/`[^`\n]+`/y, "string"],
  [/(?<=^|\n)[ \t]*(?:[-*+]|\d+\.|>)(?= )/y, "property"],
  [/\*\*[^*\n]+\*\*|__[^_\n]+__/y, "number"],
  [/!?\[[^\]\n]*\]\([^)\n]*\)/y, "name"],
];
const DIFF: readonly Rule[] = [
  [/(?<=^|\n)(?:diff |index |---|\+\+\+|@@)[^\n]*/y, "comment"],
  [/(?<=^|\n)\+[^\n]*/y, "added"],
  [/(?<=^|\n)-[^\n]*/y, "removed"],
  [/[^\n]+|\n/y, null],
];

function scan(text: string, rules: readonly Rule[], out: CodeToken[], start: number): void {
  let pos = 0;
  next: while (pos < text.length) {
    for (const [pattern, kind] of rules) {
      pattern.lastIndex = pos;
      const found = pattern.exec(text)?.[0];
      if (!found) continue;
      const end = pos + found.length;
      const is = typeof kind === "function" ? kind(found, text, end) : kind;
      if (is) out.push({ from: start + pos, to: start + end, kind: is });
      pos = end;
      continue next;
    }
    pos++;
  }
}

const TAG_PARTS: readonly Rule[] = [
  SPACE,
  [/<\/?[\w:.-]+|\/?>/y, "tag"],
  DOUBLE,
  SINGLE,
  [/[\w:@.#-]+/y, "property"],
];

/** Tags with their attributes; what is inside `<script>` and `<style>` in its own language. */
function markup(text: string, out: CodeToken[]): void {
  const parts =
    /<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[\s\S]*?(?:\?>|$)|<\/?[A-Za-z][\w:.-]*(?:"[^"]*"|'[^']*'|[^'">])*>?|&#?\w+;/g;
  for (let m = parts.exec(text); m; m = parts.exec(text)) {
    const part = m[0];
    const at = m.index;
    if (part[0] === "&") out.push({ from: at, to: at + part.length, kind: "number" });
    else if (/^<[!?]/.test(part)) out.push({ from: at, to: at + part.length, kind: "comment" });
    else {
      scan(part, TAG_PARTS, out, at);
      const inner = /^<(script|style)\b/i.exec(part)?.[1]?.toLowerCase();
      if (!inner) continue;
      const from = parts.lastIndex;
      const close = text.toLowerCase().indexOf(`</${inner}`, from);
      const to = close < 0 ? text.length : close;
      scan(text.slice(from, to), inner === "style" ? CSS : JS, out, from);
      parts.lastIndex = to;
    }
  }
}

type Grammar = readonly Rule[] | typeof markup;
/** The languages offered by name, in the order of the list, with how they are written elsewhere. */
export const CODE_LANGUAGES: readonly (readonly [
  id: string,
  name: string,
  grammar: Grammar,
  aliases?: string,
])[] = [
  ["typescript", "TypeScript", JS, "ts tsx mts cts"],
  ["javascript", "JavaScript", JS, "js jsx mjs cjs node"],
  ["html", "HTML", markup, "xml svg vue svelte htm xhtml astro"],
  ["css", "CSS", CSS, "scss sass less"],
  ["json", "JSON", JSON_RULES, "jsonc json5"],
  ["python", "Python", PYTHON, "py python3"],
  [
    "shell",
    "Shell",
    SHELL,
    "sh bash zsh console terminal shellscript powershell ps1 dockerfile docker",
  ],
  ["sql", "SQL", SQL, "postgresql mysql sqlite psql"],
  ["go", "Go", GO, "golang"],
  ["rust", "Rust", RUST, "rs"],
  ["swift", "Swift", CLIKE],
  ["kotlin", "Kotlin", CLIKE, "kt kts"],
  ["java", "Java", CLIKE, "scala groovy"],
  ["csharp", "C#", CLIKE, "cs c# dotnet"],
  ["cpp", "C and C++", CLIKE, "c c++ h hpp cc objc arduino"],
  ["php", "PHP", CLIKE],
  ["ruby", "Ruby", RUBY, "rb"],
  ["dart", "Dart", CLIKE],
  ["yaml", "YAML", YAML, "yml toml ini env properties conf"],
  ["markdown", "Markdown", MARKDOWN, "md mdx"],
  ["diff", "Diff", DIFF, "patch"],
];

/** The language a name stands for (`ts` is TypeScript), or `null` for one there are no colors for. */
export function codeLanguage(
  name: string | null | undefined,
): { readonly id: string; readonly name: string } | null {
  const row = rowOf(name);
  return row ? { id: row[0], name: row[1] } : null;
}

const rowOf = (name: unknown): (typeof CODE_LANGUAGES)[number] | undefined => {
  const n = typeof name === "string" ? name.toLowerCase() : ""; // a shared page can bring anything
  return n ? CODE_LANGUAGES.find((l) => l[0] === n || l[3]?.split(" ").includes(n)) : undefined;
};

// module-state-ok: immutable table
const SIGNS: readonly (readonly [id: string, sign: RegExp])[] = [
  ["php", /^\s*<\?php/],
  ["html", /^\s*<(?:!doctype|\/?[a-z][\w-]*(?:\s[^<>]*)?>)/i],
  ["diff", /^(?:diff --git |@@ -\d)/m],
  ["json", /^\s*(?:\{\s*"[^"\n]*"\s*:|\[\s*[{["\d-])/],
  [
    "shell",
    /^\s*(?:#!.*sh\b|\$ |(?:npm|npx|pnpm|yarn|bun|git|cd|sudo|curl|brew|docker|pip3?|mkdir|export|echo) \S)/,
  ],
  [
    "sql",
    /^\s*(?:select|insert into|update|delete from|create (?:table|index)|alter table|with)\b[\s\S]*?\b(?:from|values|set|table|on|as)\b/i,
  ],
  ["cpp", /^\s*#include\b/m],
  ["go", /^package \w+\s*$/m],
  ["rust", /\bfn \w+[^{;]*\{|\blet mut \b/],
  ["java", /\bpublic (?:static |final )*(?:class|void|int)\b/],
  [
    "python",
    /^\s*(?:def \w+\(.*:\s*$|from [\w.]+ import |import \w+\s*$|class \w+.*:\s*$|if __name__|@\w+\s*$|print\()/m,
  ],
  [
    "typescript",
    /\b(?:const|let|var) (?:[\w$]+\s*[=:;,]|[{[])|=>|\bfunction\s*[\w$]*\(|^\s*(?:import|export) .*(?:from|[{(]|default)|\bconsole\.|\binterface \w+ \{/m,
  ],
  ["css", /^[^{}\n;=]+\{\s*[-\w]+\s*:[^{}]*\}/m],
  ["yaml", /^(?:[\w-]+:(?: .*)?\n(?:[ \t-].*\n?)*){2,}/],
];

/** The language the code itself looks like, or `null` when nothing speaks for one. */
export function guessLanguage(text: string): string | null {
  const head = text.slice(0, 4000);
  return SIGNS.find(([, sign]) => sign.test(head))?.[0] ?? null;
}

/** Longer code stays plain: coloring it on each key would be felt. */
export const MAX_CODE = 40_000;

/**
 * The colored pieces of some code, in order. Without a language it goes by what the code looks like.
 *
 * @example
 * codeTokens("let a = 1;", "js"); // [{ from: 0, to: 3, kind: "keyword" }, { from: 8, to: 9, kind: "number" }]
 */
export function codeTokens(text: string, language: string | null): readonly CodeToken[] {
  if (text.length > MAX_CODE) return [];
  const row = rowOf(language ?? guessLanguage(text));
  if (!row) return [];
  const out: CodeToken[] = [];
  const grammar = row[2];
  if (typeof grammar === "function") grammar(text, out);
  else scan(text, grammar, out, 0);
  return out;
}
