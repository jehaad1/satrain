import { InputRule, type ProseMark, type TiptapEditor } from "../../kernel/index.ts";
import { sanitizeUrl } from "../../schema/url-policy.ts";

/** Delimiter after which a closing `_` may complete an emphasis (never mid-word: `snake_case_name`). */
const BOUNDARY = '[\\s.,;:!?)\\]"”’»]';

type Handler = ConstructorParameters<typeof InputRule>[0]["handler"];

/**
 * `_x_` / `__x__` emphasis. Unlike `*x*` it must not fire inside identifiers, so the rule completes only when a
 * boundary character is typed after the closing underscore (EC-INP-06).
 */
function underscoreMark(markName: "italic" | "bold", editor: TiptapEditor): InputRule | null {
  const type = editor.schema.marks[markName];
  if (!type) return null;
  const delim = markName === "bold" ? "__" : "_";
  const body = markName === "bold" ? "(?:(?!__)[^\\n])+?" : "[^_\\n]+?";
  const re = new RegExp(`(?:^|\\s)(${delim}(?!\\s)(${body})(?<!\\s)${delim})(${BOUNDARY})$`);
  return new InputRule({
    find: (text) => {
      const m = re.exec(text);
      const [whole, group = "", inner = "", boundary = ""] = m ?? [];
      if (!m || !whole) return null;
      const lead = whole.length - group.length - boundary.length;
      return { index: m.index + lead, text: group + boundary, data: { inner } };
    },
    handler: ({ state, range, match }) => {
      const inner = String(match.data?.["inner"] ?? "");
      const boundary = match[0].slice(-1);
      const { tr } = state;
      const start = range.from;
      tr.replaceWith(start, range.to, [
        state.schema.text(inner, [type.create()]),
        state.schema.text(boundary),
      ]);
      tr.removeStoredMark(type);
      return undefined;
    },
  });
}

/** `[text](url)` → a link, but only for URLs the link policy allows. */
function markdownLink(editor: TiptapEditor): InputRule | null {
  const type = editor.schema.marks["link"];
  if (!type) return null;
  const re = /\[([^\]\n]+)\]\(([^)\s]+)\)$/;
  return new InputRule({
    find: (text) => {
      const m = re.exec(text);
      return m
        ? { index: m.index, text: m[0], data: { label: m[1] ?? "", url: m[2] ?? "" } }
        : null;
    },
    handler: ({ state, range, match }) => {
      const href = sanitizeUrl(match.data?.["url"]);
      if (!href) return null;
      const label = String(match.data?.["label"] ?? "");
      state.tr.replaceWith(range.from, range.to, state.schema.text(label, [type.create({ href })]));
      state.tr.removeStoredMark(type);
      return undefined;
    },
  });
}

// module-state-ok: immutable per-language quote tables, never mutated
const QUOTES: Readonly<Record<string, readonly [string, string, string, string]>> = {
  de: ["„", "“", "‚", "‘"],
  fr: ["« ", " »", "‹ ", " ›"],
  es: ["«", "»", "“", "”"],
  it: ["«", "»", "“", "”"],
  ru: ["«", "»", "„", "“"],
  sv: ["”", "”", "’", "’"],
};
// module-state-ok: immutable (every other language)
const PLAIN_QUOTES = ["“", "”", "‘", "’"] as const;
/** Scripts with their own punctuation: Latin quotes are never put in (EC-INP-19). */
const OWN_QUOTES = /^(ar|fa|he|ur|ja|zh|ko|th)$/;

function opensQuote(before: string): boolean {
  return /(?:^|[\s([{—–“‘«„-])$/.test(before);
}

/** Locale-aware typography: smart quotes, ©®™, arrows, ellipsis, dashes. Never inside code. */
function typography(locale: () => string, quotesOnly: boolean): InputRule[] {
  // Asked at every key: the language of an open editor can change.
  const lang = (): string => locale().split("-")[0]?.toLowerCase() ?? "en";
  const replace = (
    find: RegExp,
    to: string | ((before: string) => string | null | undefined),
  ): InputRule =>
    new InputRule({
      find,
      handler: ({ state, range: { from, to: end } }) => {
        const words =
          typeof to === "string"
            ? to
            : to(state.doc.textBetween(Math.max(0, from - 1), from, "\n", "\u0000"));
        if (words) state.tr.insertText(words, from, end);
      },
    });
  const quote = (open: 0 | 2, close: 1 | 3) => (before: string) =>
    OWN_QUOTES.test(lang())
      ? null
      : (QUOTES[lang()] ?? PLAIN_QUOTES)[opensQuote(before) ? open : close];
  const latin = (words: string) => (): string | null => (/^(ar|fa)$/.test(lang()) ? null : words);
  const rules = [
    replace(/"$/, quote(0, 1)),
    // Apostrophes (don't, it's) and closing single quotes share one glyph.
    replace(/'$/, quote(2, 3)),
    replace(/\.\.\.$/, latin("…")),
  ];
  if (!quotesOnly)
    rules.push(
      replace(/--$/, latin("—")),
      replace(/\(c\)$/i, "©"),
      replace(/\(r\)$/i, "®"),
      replace(/\(tm\)$/i, "™"),
      replace(/->$/, "→"),
      replace(/<-$/, "←"),
    );
  return rules;
}

/** All Satrain input rules whose features are enabled. */
export function satrainInputRules(
  editor: TiptapEditor,
  enabled: ReadonlySet<string>,
  options: { readonly typography: boolean | "quotes"; readonly locale: () => string },
): InputRule[] {
  const rules: (InputRule | null)[] = [
    enabled.has("italic") ? underscoreMark("italic", editor) : null,
    enabled.has("bold") ? underscoreMark("bold", editor) : null,
    enabled.has("link") ? markdownLink(editor) : null,
  ];
  const out = rules.filter((r): r is InputRule => r !== null);
  if (options.typography) out.push(...typography(options.locale, options.typography === "quotes"));
  return out;
}

export type { Handler, ProseMark };
