import { jsonEqual } from "../internal/json.ts";
import { leafText } from "../io/text.ts";
import { Fragment, type NodeType, type ProseNode } from "../kernel/index.ts";

type Attrs = Readonly<Record<string, unknown>>;

/** The id of a block. */
export const idOf = (node: ProseNode): string | null => {
  const id: unknown = node.attrs["id"];
  return typeof id === "string" ? id : null;
};

/** A line of text, and how far it is inside the block it goes by. */
export interface Line {
  readonly node: ProseNode;
  readonly deep: number;
}

/**
 * The line that goes by the id of this block: the block itself, or the first line in it when that has no id of its own.
 * A toggle has the id of the line it was made of, and its title is that line.
 */
export function lineOf(block: ProseNode | undefined): Line | null {
  let node = block;
  for (let deep = 0; node; deep++) {
    if (node.isTextblock) return { node, deep };
    const first: ProseNode | null = node.firstChild;
    if (!first || idOf(first) !== null) return null;
    node = first;
  }
  return null;
}

/** Where `from`…`to` of the old inline content became other content of the new one. */
interface Change {
  readonly from: number;
  readonly to: number;
  readonly newTo: number;
}

/** The part in which the two differ. */
export function changeOf(old: Fragment, next: Fragment): Change | null {
  const from = old.findDiffStart(next);
  const end = old.findDiffEnd(next);
  if (from === null || !end) return null;
  // Repeated letters can make the two scans cross ("aa" → "aaa").
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  return { from, to: end.a + overlap, newTo: end.b + overlap };
}

const textOf = (words: Fragment): string => words.textBetween(0, words.size, undefined, "\ufffc");

/** Every attribute as the side left it that changed it; `mine` wins where both did (it reaches the server last). */
export function mergeAttrs(base: ProseNode, mine: ProseNode, theirs: ProseNode): Attrs {
  const changed = Object.entries(mine.attrs as Attrs).filter(
    ([key, v]) => !jsonEqual(v, base.attrs[key]),
  );
  return { ...theirs.attrs, ...Object.fromEntries(changed) };
}

/** Both sides changed one block: `mine`'s change made on top of `theirs`. Where they meet, both texts stay. */
export function mergeBlock(base: ProseNode, mine: ProseNode, theirs: ProseNode): ProseNode {
  const attrs = mergeAttrs(base, mine, theirs);
  const type = mine.type === base.type ? theirs.type : mine.type;
  let content = theirs.content;
  const m = changeOf(base.content, mine.content);
  if (m) {
    const t = changeOf(base.content, theirs.content) ?? { from: m.from, to: m.from, newTo: m.from };
    const shift = t.newTo - t.to;
    const from = m.from < t.from ? m.from : m.from >= t.to ? m.from + shift : t.newTo;
    const to = m.to <= t.from ? m.to : m.to >= t.to ? m.to + shift : t.from;
    const theirWords = content.cut(t.from, t.newTo);
    // (Not when they only gave it another format.)
    const isNew = textOf(theirWords) !== textOf(base.content.cut(t.from, t.to));
    // Mine only gave it another format: that must not write words again which they took out or took to another line.
    if (isNew && textOf(mine.content) === textOf(base.content)) {
      const formatted = mine.content
        .cut(0, t.from)
        .append(theirWords)
        .append(mine.content.cut(t.to));
      return make(type, attrs, formatted, theirs);
    }
    content = content
      .cut(0, from)
      .append(mine.content.cut(m.from, m.newTo))
      // (What they wrote inside a piece that went on this side: an Enter took the piece to another line.)
      // (Written right behind it, they are in the rest that follows.)
      .append(
        m.from < t.from && m.to >= t.to && m.to > t.from && isNew ? theirWords : Fragment.empty,
      )
      .append(content.cut(m.from === m.to ? from : Math.max(from, to)));
  }
  return make(type, attrs, content, theirs);
}

function make(type: NodeType, attrs: Attrs, words: Fragment, theirs: ProseNode): ProseNode {
  const content = fitting(type, words);
  return type.validContent(content) ? type.create(attrs, content, theirs.marks) : theirs;
}

/** What a line of this kind can hold of it: code has no formats, and of a mention only its words. */
function fitting(type: NodeType, content: Fragment): Fragment {
  if (type.validContent(content)) return content;
  const out: ProseNode[] = [];
  content.forEach((node) => {
    const fits = node.isText || type.contentMatch.matchType(node.type) !== null;
    const words = fits ? "" : leafText(node);
    if (fits) out.push(node.mark(type.allowedMarks(node.marks)));
    else if (words) out.push(node.type.schema.text(words));
  });
  return Fragment.fromArray(out);
}
