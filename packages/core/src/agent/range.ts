import type { JSONObject } from "../internal/json.ts";
import {
  Fragment,
  type ProseNode,
  type ResolvedPos,
  type Schema,
  Slice,
  type Transaction,
} from "../kernel/index.ts";
import { carryAttrs, carryMarks } from "./carry.ts";
import { putAll, type Redact } from "./keep.ts";

/** A part of the document as a model reads it. */
export interface RangeMarkdown {
  /** What this is about: the range itself, or the whole table (toggle, set of columns) when it cannot be cut there. */
  readonly from: number;
  readonly to: number;
  readonly markdown: string;
  /** `inline`: words of one block. `code`: lines of a code block. `blocks`: anything else. */
  readonly shape: "inline" | "code" | "blocks";
  /**
   * The parts Markdown has no words for (mentions, pictures, databases …). In `markdown` they stand as `⟦1: label⟧`,
   * `⟦2: label⟧` …; `parseMarkdown` and `replaceRange` put them back.
   */
  readonly kept: readonly JSONObject[];
}

const clamp = (n: number, max: number): number => Math.max(0, Math.min(max, n));

const atHome = (schema: Schema, content: Fragment): boolean =>
  schema.topNodeType.contentMatch.matchFragment(content) !== null;

/** The range as it can be read and replaced: cells, summaries and columns do not stand alone, so all of it is meant. */
function whole(doc: ProseNode, range: { readonly from: number; readonly to: number }) {
  const from = clamp(range.from, doc.content.size);
  const to = clamp(Math.max(range.from, range.to), doc.content.size);
  const $from = doc.resolve(from);
  let depth = $from.sharedDepth(to);
  const home = $from.node(depth);
  if (home.isTextblock) return { from, to, home, content: home.content };
  const cut = doc.slice(from, to).content;
  if (atHome(doc.type.schema, cut)) return { from, to, home, content: cut };
  if (isList(home)) return { from, to, home, content: Fragment.from(home.copy(cut)) };
  while (depth > 1 && !atHome(doc.type.schema, Fragment.from($from.node(depth)))) depth--;
  const all = $from.node(depth);
  return {
    from: $from.before(depth),
    to: $from.after(depth),
    home: $from.node(depth - 1),
    content: Fragment.from(all),
  };
}

const isList = (node: ProseNode): boolean =>
  /^(listItem|taskItem)\+$/.test(node.type.spec.content ?? "");

/** Read a range for a model (see {@link RangeMarkdown}). */
export function readRange(
  doc: ProseNode,
  range: { readonly from: number; readonly to: number },
  write: (content: readonly JSONObject[]) => string,
  redact?: Redact,
): RangeMarkdown {
  const { from, to, home, content } = whole(doc, range);
  if (home.isTextblock && home.type.spec.code)
    return { from, to, markdown: doc.textBetween(from, to, "\n"), shape: "code", kept: [] };
  const kept: JSONObject[] = [];
  if (home.isTextblock) {
    const inline = putAll(doc.slice(from, to).content.content, kept, redact);
    const markdown = write([{ type: "paragraph", content: inline }]);
    return { from, to, markdown, shape: "inline", kept };
  }
  const markdown = write(putAll(content.content, kept, redact));
  return { from, to, markdown, shape: "blocks", kept };
}

/** How deep the first (last) block of the answer joins the block that the range begins (ends) in. */
function openness(
  $pos: ResolvedPos,
  top: number,
  edge: ProseNode | null,
  side: "firstChild" | "lastChild",
): number {
  if (!edge || !$pos.parent.isTextblock) return 0;
  const chain: ProseNode[] = [];
  for (let n: ProseNode | null = edge; n && !n.isInline; n = n[side]) chain.push(n);
  if (!chain.at(-1)?.isTextblock) return 0;
  const cut =
    side === "firstChild" ? $pos.parentOffset > 0 : $pos.parentOffset < $pos.parent.content.size;
  const same = chain.every((n, i) => {
    const depth = $pos.depth - (chain.length - 1 - i);
    const here = depth > 0 ? $pos.node(depth) : null;
    return here?.type === n.type && (here.attrs["level"] ?? null) === (n.attrs["level"] ?? null);
  });
  if (same && (cut || $pos.depth - chain.length <= top)) return chain.length;
  return cut && chain.length === 1 && edge.type.name === "paragraph" ? 1 : 0;
}

/** Write `blocks` in the place of `from..to`: nothing outside the range changes. Throws when they do not fit. */
export function writeRange(
  tr: Transaction,
  range: { readonly from: number; readonly to: number },
  blocks: readonly JSONObject[],
): void {
  const { doc } = tr;
  const { schema } = doc.type;
  const { from, to, home, content: old } = whole(doc, range);
  const nodes = blocks.map((b) => schema.nodeFromJSON(b));
  const [only] = nodes;
  if (home.isTextblock && nodes.length === 1 && only?.isTextblock && !only.type.spec.code) {
    const before = doc.slice(from, to).content.content;
    const inline = carryMarks(before, only.content.content);
    tr.replaceWith(
      from,
      to,
      inline.map((n) => n.mark(home.type.allowedMarks(n.marks))),
    );
    tr.doc.check();
    return;
  }
  const before = home.isTextblock ? [home.copy(doc.slice(from, to).content)] : old.content;
  const fresh = Fragment.from([...carryAttrs(before, carryMarks(before, nodes))]);
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  const top = $from.sharedDepth(to) - (home.isTextblock ? 1 : 0);
  const openStart = openness($from, top, fresh.firstChild, "firstChild");
  const openEnd = openness($to, top, fresh.lastChild, "lastChild");
  let start = from;
  let end = to;
  // A block that goes as a whole leaves no empty block behind.
  if (openStart === 0)
    for (let d = $from.depth; d > top && start === $from.start(d); d--) start = $from.before(d);
  if (openEnd === 0) for (let d = $to.depth; d > top && end === $to.end(d); d--) end = $to.after(d);
  if (openStart === 0 && openEnd === 0) {
    // All items of a list became something else: the list goes with them.
    for (let $a = doc.resolve(start); $a.depth > 0; $a = doc.resolve(start)) {
      const { parent, depth } = $a;
      if (parent.isTextblock || parent.type.contentMatch.matchFragment(fresh)) break;
      if (start !== $a.start() || end !== $a.end()) break;
      start = $a.before(depth);
      end = $a.after(depth);
    }
  }
  tr.replace(start, end, new Slice(fresh, openStart, openEnd));
  tr.doc.check();
}
