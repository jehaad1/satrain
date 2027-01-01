import { BLOCK_ID_LENGTH } from "../ids/generate.ts";
import {
  type EditorState,
  Fragment,
  type NodeType,
  type ProseNode,
  type Schema,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { hashJSON } from "../stores/hash.ts";
import { placeAfter } from "./caret-line.ts";
import { cleanNode } from "./clean.ts";
import { firstId } from "./fillers.ts";
import { goAlong } from "./go-along.ts";
import type { LetterIds } from "./letter-ids.ts";
import { addedRanges } from "./ranges.ts";
import { numbersWith } from "./undo-letters.ts";

/** Engine nodes made from one element of a shared document. */
export interface SharedNode {
  /** Usually one; none when the element is empty and means nothing; more when content had to move out of it. */
  readonly nodes: readonly ProseNode[];
  /** The element is not what the schema allows: somebody has to write the repaired form back. */
  readonly repaired: boolean;
}

/**
 * An element of a shared document as engine nodes. Two changes that are each fine can merge into something the schema
 * forbids (a callout whose only two lines were removed by two people). What is missing is added and what does not fit
 * moves out, right behind: nothing anybody wrote is dropped. Attributes that could stop the page are put right. Every client gets the same result from the same element.
 * @example
 * ```ts
 * sharedNode(schema, "callout", { tone: "info" }, [], "12-7").nodes[0]; // a callout with an empty line
 * ```
 * @since 0.1.0
 */
export function sharedNode(
  schema: Schema,
  name: string,
  written: Readonly<Record<string, unknown>>,
  children: readonly ProseNode[],
  key: string,
): SharedNode {
  const type = schema.nodes[name];
  const inside: SharedNode = { nodes: children, repaired: true };
  // Written by a newer version, or no block at all: its text stays readable.
  if (!type || type.isText) return inside;
  try {
    return build(schema, type, written, children, key);
  } catch {
    return inside; // one block that cannot be made must not take the page away
  }
}

function build(
  schema: Schema,
  type: NodeType,
  written: Readonly<Record<string, unknown>>,
  children: readonly ProseNode[],
  key: string,
): SharedNode {
  const attrs = cleanNode(schema, type.name, written);
  const content = Fragment.fromArray([...children]);
  if (type.validContent(content)) return { nodes: [type.create(attrs, content)], repaired: false };
  const { kept, moved } = arrange(type, children);
  if (!kept || (moved.length === children.length && !isTextHolder(kept)))
    return { nodes: moved, repaired: true };
  const node = type.create(attrs, Fragment.fromArray(named(kept, key)));
  return { nodes: [node, ...moved], repaired: true };
}

/** Is what was filled in just an empty line? A list without items or a table without rows is better gone. */
const isTextHolder = (nodes: readonly ProseNode[]): boolean => nodes[0]?.type.isTextblock === true;

function arrange(
  type: NodeType,
  children: readonly ProseNode[],
): { readonly kept: ProseNode[] | null; readonly moved: ProseNode[] } {
  let match = type.contentMatch;
  const kept: ProseNode[] = [];
  const moved: ProseNode[] = [];
  for (const child of children) {
    let next = match.matchType(child.type);
    if (!next) {
      const before = match.fillBefore(Fragment.from(child));
      next = before && match.matchFragment(before)?.matchType(child.type) ? match : null;
      if (next && before) {
        before.forEach((n) => {
          kept.push(n);
        });
        next = match.matchFragment(before)?.matchType(child.type) ?? null;
      }
    }
    if (next && child.marks.every((m) => type.allowsMarkType(m.type))) {
      kept.push(child);
      match = next;
    } else moved.push(child);
  }
  const after = match.fillBefore(Fragment.empty, true);
  after?.forEach((n) => {
    kept.push(n);
  });
  return after ? { kept, moved } : { kept: null, moved: [...children] };
}

/** Ids for the filled-in blocks, the same on every client. */
function named(nodes: readonly ProseNode[], key: string): ProseNode[] {
  return nodes.map((node, i) => {
    if (!("id" in node.attrs) || node.attrs["id"] !== null) return node;
    const id = hashJSON([key, i]).padStart(BLOCK_ID_LENGTH, "0").slice(-BLOCK_ID_LENGTH);
    return node.type.create({ ...node.attrs, id }, node.content, node.marks);
  });
}

/** Content that moved all the way out to the page: what cannot stand there gives its text or its parts. */
function toPage(schema: Schema, nodes: readonly ProseNode[]): ProseNode[] {
  const page = schema.topNodeType;
  const out: ProseNode[] = [];
  let line: ProseNode[] = [];
  const endLine = (): void => {
    const paragraph = schema.nodes["paragraph"];
    if (line.length > 0 && paragraph) out.push(paragraph.create(null, line));
    line = [];
  };
  for (const node of nodes) {
    if (node.isInline) {
      line.push(node);
      continue;
    }
    endLine();
    if (page.contentMatch.matchType(node.type)) out.push(node);
    else out.push(...toPage(schema, node.content.content));
  }
  endLine();
  return out;
}

/**
 * Bring the document of `tr` to `nodes`, touching only what differs. Whatever is attached to a place in the text (the
 * selection, an open menu, a found word, a drag) stays there, and the cost follows the size of the change.
 * @example
 * ```ts
 * applyShared(state.tr, nodesOfTheSharedDocument);
 * ```
 * @since 0.1.0
 */
export function applyShared(tr: Transaction, nodes: readonly ProseNode[]): Transaction {
  const { doc } = tr;
  const steps = tr.steps.length;
  const schema = doc.type.schema;
  let next = Fragment.fromArray(toPage(schema, nodes));
  if (!doc.type.validContent(next)) next = fill(doc.type, next);
  try {
    align(tr, doc.content, next, 0);
    if (tr.doc.content.eq(next)) return tr;
  } catch {
    // A change that is not expressible in small steps: replace the page below.
  }
  if (tr.steps.length > steps && !tr.doc.content.eq(next))
    return tr.replaceWith(0, tr.doc.content.size, next);
  return tr.doc.content.eq(next) ? tr : tr.replaceWith(0, tr.doc.content.size, next);
}

function fill(type: NodeType, content: Fragment): Fragment {
  const { kept } = arrange(type, content.content);
  return kept ? Fragment.fromArray(kept) : content;
}

const idOf = (node: ProseNode): string | null => {
  const id: unknown = node.attrs["id"];
  return typeof id === "string" ? id : null;
};

/**
 * Walks two lists of siblings from their ends to their start (so that positions before the walk stay true) and
 * replaces the runs that differ. `start` is the position before the first of them.
 */
function align(tr: Transaction, old: Fragment, next: Fragment, start: number): void {
  const oldIds = indexByKey(old);
  const nextIds = indexByKey(next);
  /** Same block, perhaps with other text or attributes. */
  const isSame = (a: ProseNode, b: ProseNode): boolean => {
    if (a === b) return true;
    if (a.type !== b.type || a.isText) return false;
    const [mine, other] = [firstId(a), firstId(b)];
    if (mine === other || idOf(a) || idOf(b)) return mine === other;
    // Without an id and with nothing inside that says who is who: they go by their place.
    return !nextIds.has(mine ?? "") && !oldIds.has(other ?? "");
  };
  let [i, j] = [old.childCount, next.childCount];
  let pos = start + old.size;
  let runEnd = pos;
  const incoming: ProseNode[] = [];
  const flush = (): void => {
    if (pos !== runEnd || incoming.length > 0) {
      const nodes = Fragment.fromArray([...incoming].reverse());
      if (nodes.size === 0) tr.delete(pos, runEnd);
      else tr.replaceWith(pos, runEnd, nodes);
    }
    incoming.length = 0;
  };
  while (i > 0 || j > 0) {
    const a = i > 0 ? old.child(i - 1) : null;
    const b = j > 0 ? next.child(j - 1) : null;
    if (a && b && isSame(a, b)) {
      flush();
      pos -= a.nodeSize;
      runEnd = pos;
      if (a !== b) alignNode(tr, a, b, pos);
      i--;
      j--;
      continue;
    }
    // Take the old one out when it is gone, or when it went further away than the new one came.
    const wentTo = a ? nextIds.get(firstId(a) ?? "") : undefined;
    const cameFrom = b ? oldIds.get(firstId(b) ?? "") : undefined;
    const takeOld =
      a !== null &&
      (b === null ||
        wentTo === undefined ||
        wentTo >= j ||
        (cameFrom !== undefined && cameFrom < i && i - cameFrom < j - wentTo));
    if (takeOld && a) {
      pos -= a.nodeSize;
      i--;
    } else if (b) {
      incoming.push(b);
      j--;
    }
  }
  flush();
}

function indexByKey(list: Fragment): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  list.forEach((node, _offset, index) => {
    const key = firstId(node);
    if (key) out.set(key, index);
  });
  return out;
}

function alignNode(tr: Transaction, a: ProseNode, b: ProseNode, pos: number): void {
  if (!a.content.eq(b.content)) {
    if (a.isTextblock) alignText(tr, a, b, pos + 1);
    else align(tr, a.content, b.content, pos + 1);
  }
  for (const [key, value] of Object.entries(b.attrs))
    if (!Object.is(a.attrs[key], value)) tr.setNodeAttribute(pos, key, value);
}

function alignText(tr: Transaction, a: ProseNode, b: ProseNode, start: number): void {
  const from = a.content.findDiffStart(b.content);
  const end = a.content.findDiffEnd(b.content);
  if (from === null || !end) return;
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  const [to, newTo] = [end.a + overlap, end.b + overlap];
  if (newTo > from) tr.replaceWith(start + from, start + to, b.content.cut(from, newTo));
  else tr.delete(start + from, start + to);
}

/** The numbers of the letters between two places. */
function lettersIn(ids: LetterIds, doc: ProseNode, ends: readonly [number, number]): Set<number> {
  const [from, to] = [Math.min(...ends), Math.max(...ends)];
  const out = new Set<number>();
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    ids.of(node).forEach((id, i) => {
      if (pos + 1 + i >= from && pos + 1 + i < to) out.add(id);
    });
    return false;
  });
  return out;
}

/** Would the range take in letters that were on the page before, and not in it? */
function takesMore(
  ids: LetterIds,
  before: ProseNode,
  was: readonly [number, number],
  after: ProseNode,
  now: readonly [number, number],
): boolean {
  if (now[0] === now[1]) return false;
  const old = lettersIn(ids, before, was);
  const more = [...lettersIn(ids, after, now)].filter((id) => !old.has(id));
  if (more.length === 0) return false;
  const all = lettersIn(ids, before, [0, before.content.size]);
  return more.some((id) => all.has(id));
}

/**
 * The selection after a change from outside. A caret stays with the letter before it, a range does not grow, and both
 * follow their letters when somebody moved them, or took them away and an undo wrote them again. Selected blocks and cells stay selected. `place` puts it somewhere else.
 * @example
 * ```ts
 * keepSelection(applyShared(state.tr, nodes), state);
 * ```
 * @since 0.1.0
 */
export function keepSelection(
  tr: Transaction,
  before: EditorState,
  place: { readonly anchor: number; readonly head: number } | null = null,
): Transaction {
  const { selection } = before;
  if (!place && !(selection instanceof TextSelection)) return tr;
  const inside = (pos: number): number => Math.max(0, Math.min(tr.doc.content.size, pos));
  let [anchor, head] = [selection.anchor, selection.head];
  if (place) ({ anchor, head } = place);
  else {
    const empty = anchor === head;
    const atAnchor = empty || anchor > head ? -1 : 1;
    const atHead = empty || anchor < head ? -1 : 1;
    const ids = numbersWith(before, tr);
    const go = (pos: number, side: -1 | 1): number | null =>
      ids && goAlong(ids, before.doc, tr.doc, tr.mapping, pos, side, !empty);
    const went = [go(anchor, atAnchor), go(head, atHead)] as const;
    const stays = [
      placeAfter(before.doc, tr, anchor, atAnchor, !empty),
      placeAfter(before.doc, tr, head, atHead, !empty),
    ] as const;
    const added = addedRanges(tr.mapping);
    // Somewhere else than in the piece that was written over its place.
    const isAway = (to: number | null, stay: number): boolean =>
      to !== null &&
      to !== stay &&
      !added.some((r) => r.from <= Math.min(to, stay) && Math.max(to, stay) <= r.to);
    const isTurned = (from: number, to: number): boolean => (from - to) * (anchor - head) < 0;
    const isTorn = isAway(went[0], stays[0]) !== isAway(went[1], stays[1]);
    const [start, end] = [went[0] ?? stays[0], went[1] ?? stays[1]];
    // Only one end went elsewhere, they changed places, or something else stands between them: nobody selected what is between them now.
    const isMore =
      ids !== null &&
      went.some((to) => to !== null) &&
      takesMore(ids, before.doc, [anchor, head], tr.doc, [start, end]);
    [anchor, head] = [isTorn || isMore || isTurned(start, end) ? end : start, end];
  }
  const next = TextSelection.between(tr.doc.resolve(inside(anchor)), tr.doc.resolve(inside(head)));
  return next.eq(tr.selection) ? tr : tr.setSelection(next);
}
