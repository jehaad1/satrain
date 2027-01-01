import { MarkdownManager } from "@tiptap/markdown";
import { hideTabs, showTabs } from "./markdown-tabs.ts";

type Marked = MarkdownManager["instance"];
type Rules = Parameters<Marked["use"]>[0];
type Extensions = NonNullable<Marked["defaults"]["extensions"]>;

/**
 * What may be read again in one paragraph (or one cell, one heading) in search of the end of an emphasis. A sign that
 * nothing closes makes the parser read on to the end of its paragraph, so thousands of them would stop the page. Over
 * the limit only emphasis is left as it is written; links, code and all words are read as ever.
 */
const MOST_IN_RUN = 40_000_000;
/** The same for a whole text. Each paragraph after it still has a share, so no paragraph takes anything from the next. */
const MOST_IN_TEXT = 160_000_000;
const SHARE = 400_000;

/** A sign that can open an emphasis here: one that cannot costs nothing. */
const OPENS = /^([*_~])\1*[^\s*_~]/;
/** The last place where a run of `sign` stands right behind something: only there can it end an emphasis. */
function lastEnd(text: string, sign: string): number {
  for (let at = text.lastIndexOf(sign); at > 0; at = text.lastIndexOf(sign, at - 1)) {
    while (at > 0 && text[at - 1] === sign) at--;
    if (at > 0 && !/\s/.test(text.charAt(at - 1))) return at;
  }
  return -1;
}
const WORD = /[\p{L}\p{N}]$/u;

/** What a backslash can stand before, by the rules of Markdown. */
// module-state-ok: the library sets `lastIndex` and reads to the end each time
const ESCAPED = /\\([!-/:-@[-`{-~])/g;

/** A Markdown parser that belongs to one codec, and what tells it that a new text begins. */
export interface MarkdownParser {
  readonly marked: Marked;
  begin(): void;
}

/**
 * The library registers the syntax of every extension in the one `marked` of the page: each editor would make the next
 * one slower, and the host's own `marked` would learn our syntax. Each codec gets a parser of its own instead.
 */
export function createMarkdownParser(): MarkdownParser {
  const { Lexer, Tokenizer, getDefaults } = new MarkdownManager().instance;
  const tokenizer = new Tokenizer();
  let inRun = 0;
  let inText = 0;
  let depth = 0;
  /** For each depth: the text it reads, and the last place of each sign that can end something there. */
  let ends: { text: string; last: Record<string, number> }[] = [];

  /** Can a sign like the first one of `src` end anything behind it? A sum or a file name costs nothing then. */
  const isOpen = (src: string, masked: string): boolean => {
    let here = ends[depth];
    if (here?.text !== masked) {
      here = { text: masked, last: {} };
      ends[depth] = here;
    }
    const sign = src.charAt(0);
    here.last[sign] ??= lastEnd(masked, sign);
    return masked.length - src.length < here.last[sign];
  };

  const { emStrong, del } = tokenizer;
  const limited =
    (rule: typeof emStrong): typeof emStrong =>
    (src, masked, before = "") => {
      const opens = OPENS.test(src) && !(src.startsWith("_") && WORD.test(before));
      if (opens && (inRun < 0 || !isOpen(src, masked))) return undefined;
      const found = rule.call(tokenizer, src, masked, before);
      // Its own length, or the rest of the paragraph when nothing closes it.
      inRun -= found ? found.raw.length : opens ? src.length : 0;
      return found;
    };
  tokenizer.emStrong = limited(emStrong);
  tokenizer.del = limited(del as unknown as typeof emStrong) as unknown as typeof del; // as-ok: same arguments, another `type`

  class OwnLexer extends Lexer {
    constructor(options: Marked["defaults"] = defaults) {
      super(options);
      // The library takes `\😀` for one escaped sign and then cuts everything behind it one place too early.
      const { rules } = tokenizer;
      tokenizer.rules = { ...rules, inline: { ...rules.inline, anyPunctuation: ESCAPED } };
    }
    override lex(src: string) {
      const hidden = hideTabs(src);
      return hidden ? showTabs(super.lex(hidden.text), hidden.sign) : super.lex(src);
    }
    override inlineTokens(...args: Parameters<InstanceType<Marked["Lexer"]>["inlineTokens"]>) {
      if (depth++ > 0) {
        const inner = super.inlineTokens(...args);
        depth--;
        return inner;
      }
      const given = Math.max(SHARE, Math.min(MOST_IN_RUN, inText));
      inRun = given;
      const tokens = super.inlineTokens(...args);
      inText -= given - inRun;
      depth = 0;
      ends = [];
      return tokens;
    }
  }

  const known: Extensions = { renderers: {}, childTokens: {} };
  const defaults: Marked["defaults"] = { ...getDefaults(), tokenizer, extensions: known };
  const use = ({ extensions }: Rules): void => {
    for (const rule of extensions ?? []) {
      if (!("tokenizer" in rule) || !rule.level) continue;
      const { level, start, tokenizer: read } = rule;
      const block = level === "block";
      const rules = known[level] ?? [];
      known[level] = rules;
      rules.unshift(read);
      if (!start) continue;
      const place = block ? "startBlock" : "startInline";
      const starts = known[place] ?? [];
      known[place] = starts;
      // Where a paragraph could end is asked for: after its first line, and no further than the empty line that ends it
      // in any case, or a long document would be read once more for each of its blocks.
      starts.push(function (src) {
        if (!block) return start.call(this, src);
        const lines = src.split(/\n[ \t]*\n/, 1)[0] ?? "";
        const second = lines.indexOf("\n") + 1;
        const at = second > 0 ? start.call(this, lines.slice(second)) : undefined;
        return at === undefined || at < 0 ? -1 : at + second;
      });
    }
  };
  const own = {
    defaults,
    use,
    Lexer: OwnLexer,
    lexer: (src: string) => new OwnLexer(defaults).lex(src),
  };
  return {
    marked: own as unknown as Marked, // as-ok: the four parts of `marked` that MarkdownManager uses
    begin: () => {
      inText = MOST_IN_TEXT;
      depth = 0;
    },
  };
}
