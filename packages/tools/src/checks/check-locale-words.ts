/** Messages by key. */
export type Words = Readonly<Record<string, string>>;

/** The end of the `{…}` that starts at `start`; -1 when it never ends. */
function closing(text: string, start: number): number {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

interface Parts {
  /** Names of the values: `{name}`. */
  readonly names: ReadonlySet<string>;
  /** Plural values and the forms each has. */
  readonly plurals: ReadonlyMap<string, readonly string[]>;
  readonly broken: boolean;
}

/** The values and plural forms of a message. */
export function partsOf(message: string): Parts {
  const names = new Set<string>();
  const plurals = new Map<string, string[]>();
  let broken = false;
  const walk = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      if (text[i] === "}") broken = true;
      if (text[i] !== "{") continue;
      const end = closing(text, i);
      if (end < 0) {
        broken = true;
        return;
      }
      const inner = text.slice(i + 1, end);
      const plural = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
      if (plural) {
        const [, name = "", body = ""] = plural;
        const forms: string[] = [];
        for (let at = 0; ; ) {
          const form = /\s*([^\s{}]+)\s*\{/y;
          form.lastIndex = at;
          const hit = form.exec(body);
          if (!hit) {
            if (body.slice(at).trim() !== "") broken = true;
            break;
          }
          const stop = closing(body, form.lastIndex - 1);
          if (stop < 0) {
            broken = true;
            break;
          }
          forms.push(hit[1] ?? "");
          walk(body.slice(form.lastIndex, stop));
          at = stop + 1;
        }
        plurals.set(name, forms);
      } else if (/^\w+$/.test(inner)) names.add(inner);
      else broken = true;
      i = end;
    }
  };
  walk(message);
  return { names, plurals, broken };
}

/** The plural forms whole numbers have in a language. */
export function formsOf(tag: string): string[] {
  const rules = new Intl.PluralRules(tag);
  const seen = new Set<string>(["other"]);
  for (let n = 0; n <= 1200; n++) seen.add(rules.select(n));
  seen.add(rules.select(1_000_000));
  return [...seen];
}

// module-state-ok: immutable lookup tables
const SCRIPTS: Readonly<Record<string, RegExp>> = {
  ar: /\p{Script=Arabic}/u,
  fa: /\p{Script=Arabic}/u,
  ur: /\p{Script=Arabic}/u,
  he: /\p{Script=Hebrew}/u,
  ru: /\p{Script=Cyrillic}/u,
  uk: /\p{Script=Cyrillic}/u,
  bg: /\p{Script=Cyrillic}/u,
  sr: /\p{Script=Cyrillic}/u,
  el: /\p{Script=Greek}/u,
  hi: /\p{Script=Devanagari}/u,
  bn: /\p{Script=Bengali}/u,
  th: /\p{Script=Thai}/u,
  ko: /\p{Script=Hangul}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u,
  zh: /\p{Script=Han}/u,
};

/** What is wrong with the words of language `id`, one line each; empty when it is complete and well formed. */
export function checkWords(id: string, en: Words, words: Words): string[] {
  const out: string[] = [];
  const forms = formsOf(id);
  const script = SCRIPTS[id.split("-")[0] ?? ""];
  let same = 0;
  let long = 0;
  for (const key of Object.keys(en)) {
    const from = en[key] ?? "";
    const to = words[key];
    if (typeof to !== "string" || to.trim() === "") {
      out.push(`${key}: missing`);
      continue;
    }
    const a = partsOf(from);
    const b = partsOf(to);
    if (b.broken) out.push(`${key}: braces do not match: ${to}`);
    const wanted = new Set([...a.names, ...a.plurals.keys()]);
    const has = new Set([...b.names, ...b.plurals.keys()]);
    for (const name of wanted) if (!has.has(name)) out.push(`${key}: {${name}} is missing: ${to}`);
    for (const name of has)
      if (!wanted.has(name)) out.push(`${key}: {${name}} is not in English: ${to}`);
    for (const [name, had] of b.plurals) {
      if (!a.plurals.has(name)) out.push(`${key}: {${name}} is not a plural in English`);
      // Without a zero of its own, or with one form for every number, the reader falls back to "other".
      const all = had.some((form) => form !== "other");
      for (const form of all ? forms.filter((f) => f !== "zero") : ["other"])
        if (!had.includes(form)) out.push(`${key}: plural form "${form}" is missing: ${to}`);
      for (const form of had)
        if (!/^=\d+$/.test(form) && !["zero", "one", "two", "few", "many", "other"].includes(form))
          out.push(`${key}: "${form}" is no plural form`);
    }
    if (/[—–]/.test(to) && !/[—–]/.test(from)) out.push(`${key}: has a long dash: ${to}`);
    if (/^\s|\s$/.test(to) !== /^\s|\s$/.test(from)) out.push(`${key}: spaces at the ends differ`);
    if (from.endsWith("…") !== to.endsWith("…")) out.push(`${key}: "…" at the end differs: ${to}`);
    if (/[a-z]{4}/i.test(from.replace(/\{[^}]*\}/g, "")) && from === to) same++;
    const letters = /[a-z]{4,}/i.test(from.replace(/\{\w+\}/g, ""));
    if (script && letters && !script.test(to) && from !== to)
      out.push(`${key}: other script: ${to}`);
    if (from.length <= 14 && to.length > from.length * 2.5 + 8) long++;
  }
  for (const key of Object.keys(words)) if (!(key in en)) out.push(`${key}: not a message`);
  const total = Object.keys(en).length;
  if (same > total * 0.08) out.push(`${same} of ${total} messages are the English ones`);
  if (long > total * 0.03)
    out.push(`${long} short labels are more than twice as long: they will not fit a button`);
  return out;
}
