import { jsonEqual } from "../internal/json.ts";
import {
  type EditorState,
  Fragment,
  type ProseNode,
  type ResolvedPos,
  Slice,
  type Transaction,
} from "../kernel/index.ts";
import { isAllBehind, isAllThere, madeLines } from "./broken-line.ts";
import { type Along, cameAlong, settled } from "./came-along.ts";
import { caretAfter, caretIn } from "./caret-line.ts";
import { changeOf, idOf, lineOf, mergeAttrs, mergeBlock } from "./merge-line.ts";
import { fitted, hasAllOf, inside, piecesIn, without, wordsOf } from "./place-again.ts";
import { putAgain } from "./put-again.ts";
import { withThings } from "./things-back.ts";

/** The four documents of a rebase, all with the same block ids. */
export interface RebaseDocs {
  /** The last document the server confirmed. */
  readonly base: ProseNode;
  /** `base` with this client's unsent changes. */
  readonly mine: ProseNode;
  /** `base` with what the server sent. */
  readonly theirs: ProseNode;
}

interface Entry {
  readonly node: ProseNode;
  readonly pos: number;
  /** Id of the block before it in the same parent (`null` = the first child). */
  readonly previous: string | null;
  readonly parent: string | null;
}

/** Every block with an id. */
function index(doc: ProseNode): Map<string, Entry> {
  const out = new Map<string, Entry>();
  const walk = (parent: ProseNode, start: number, parentId: string | null): void => {
    let previous: string | null = null;
    parent.forEach((node, offset) => {
      const id = node.isBlock ? idOf(node) : null;
      if (id) out.set(id, { node, pos: start + offset, previous, parent: parentId });
      if (id) previous = id;
      if (node.isBlock && !node.isTextblock) walk(node, start + offset + 1, id ?? parentId);
    });
  };
  walk(doc, 0, null);
  return out;
}

type Blocks = ReadonlyMap<string, Entry>;

/** The blocks of the three documents a rebase starts from. */
interface Sides {
  readonly docs: RebaseDocs;
  readonly base: Blocks;
  readonly mine: Blocks;
  readonly theirs: Blocks;
  /** The page as it is. */
  readonly now: Blocks;
  /** Words that came along into lines one side had made: nothing of them is lost. */
  readonly along: readonly Along[];
  /** New lines that were there twice, as they should be. */
  readonly twice: Map<string, ProseNode>;
}

/** One replacement in the merged document (`null` = the range goes). */
interface Edit {
  readonly from: number;
  readonly to: number;
  readonly node: ProseNode | Fragment | null;
}

/** What a line of the merged document should be, given what each side made of it. */
function expected(id: string, now: ProseNode, sides: Sides): ProseNode {
  const { base, mine, theirs } = sides;
  const [was, m, t] = [base, mine, theirs].map((side) => lineOf(side.get(id)?.node)?.node);
  // Made by one side only: the letters of the other in it came along with the end of a line that was split.
  if (!was && !(m && t)) return now;
  if (!was || !m || !t) return now;
  // One side changed it. A line that says more than on that side is a merge of its own: another one was joined to it.
  const only = t.eq(was) ? m : m.eq(was) ? t : null;
  if (only) return now.eq(was) || now.content.size < only.content.size ? only : now;
  // Both changed it. The rebase merges letter by letter; only a copy that knows one side alone needs help.
  if (now.eq(m) || now.eq(t)) {
    // Of what went along with the end of a line that the other one broke, only the kind is missing.
    const made = madeLines(sides);
    const [mine, theirs] = [
      !now.eq(m) && (isAllThere(was, t, m, made) || isAllBehind(id, was, m, sides))
        ? m.copy(was.content)
        : m,
      !now.eq(t) && (isAllThere(was, m, t, made) || isAllBehind(id, was, t, sides))
        ? t.copy(was.content)
        : t,
    ];
    return mergeBlock(was, mine, theirs);
  }
  if (now.eq(was)) return mergeBlock(was, m, t);
  // A line of another kind may have taken the words and left out the things between them (a mention in code).
  if (now.type === was.type) {
    // (Only its new kind may have found no place.)
    const turned = [m, t].find((side) => side.type !== was.type);
    return turned ? mergeBlock(was, turned.copy(was.content), now) : now;
  }
  // A side that wrote at two places counts as one change with all between them: where the other one changed something
  // in there, the two cannot be told apart, and what was deleted would come back.
  const [x, y] = [changeOf(was.content, m.content), changeOf(was.content, t.content)];
  if (x && y && x.from < y.to && y.from < x.to) return withThings(now, was, [m, t]);
  const both = mergeBlock(was, m, t);
  return both.type === now.type && hasAllOf(both, now) ? both : now;
}

/** What the line of this block lacks. Only that is written: somebody may be typing in the rest of it right now. */
function lostIn(id: string, { node, pos }: Pick<Entry, "node" | "pos">, sides: Sides): Edit | null {
  const line = lineOf(node);
  if (!line) return null;
  const now = line.node;
  const want = expected(id, sides.twice.get(id) ?? now, sides);
  const from = pos + line.deep;
  if (line.deep === 0 && !want.sameMarkup(now))
    return { from, to: from + now.nodeSize, node: want };
  // (A title stays a title, whatever the line is on the other side.)
  const change = changeOf(now.content, want.content);
  if (!change || !now.type.validContent(want.content)) return null;
  const start = from + 1;
  const words = want.content.cut(change.from, change.newTo);
  const text = words.textBetween(0, words.size);
  if (text && sides.along.some((one) => one.source === id && one.words.includes(text))) return null;
  return { from: start + change.from, to: start + change.to, node: words };
}

/** A block that holds other blocks (or none) gets the attributes a rewrite of its node dropped; its content stays. */
function restoreAttrs(
  tr: Transaction,
  id: string,
  { node, pos }: Pick<Entry, "node" | "pos">,
  { base, mine, theirs }: Sides,
): void {
  const was = base.get(id)?.node;
  const [m, t] = [mine.get(id)?.node, theirs.get(id)?.node];
  if (!was || m?.type !== node.type || t?.type !== node.type) return;
  // No step changes a size, so the positions of the other edits stay valid.
  for (const [key, value] of Object.entries(mergeAttrs(was, m, t)))
    if (!jsonEqual(node.attrs[key], value)) tr.setNodeAttribute(pos, key, value);
}

/** Where this block is, with the item (and the list) that hold nothing else. `null`: it cannot go from there. */
function withItsHolder($at: ResolvedPos, node: ProseNode): Pick<Edit, "from" | "to"> | null {
  let [$pos, size] = [$at, node.nodeSize];
  while (!$pos.parent.canReplace($pos.index(), $pos.index() + 1)) {
    if ($pos.depth === 0 || $pos.parent.childCount > 1 || $pos.parent.type.spec.isolating)
      return null;
    size = $pos.parent.nodeSize;
    $pos = $pos.doc.resolve($pos.before());
  }
  return { from: $pos.pos, to: $pos.pos + size };
}

/** Of a block that is there twice, the second copy goes (also from `now`). The id plugin has given it a new id. */
function dropCopies(
  merged: ProseNode,
  doc: ProseNode,
  now: Map<string, Entry>,
  sides: Sides,
): Edit[] {
  const edits: Edit[] = [];
  let copyEnd = -1;
  for (const [id, { node, pos }] of now) {
    const old = merged.nodeAt(pos);
    const first = old && idOf(old);
    const inCopy = pos < copyEnd;
    if (!inCopy && (!first || first === id || !now.has(first))) continue;
    now.delete(id);
    const right = first && settled(first, node, sides);
    if (first && right) sides.twice.set(first, right);
    if (inCopy) continue;
    const copy = withItsHolder(doc.resolve(pos), node);
    if (!copy) continue;
    copyEnd = copy.to;
    edits.push({ ...copy, node: null });
  }
  return edits;
}

/** The block with what its line should say. */
function whole(id: string, node: ProseNode, sides: Sides): ProseNode {
  const lost = lostIn(id, { node, pos: 0 }, sides);
  if (!lost?.node) return node;
  if (!(lost.node instanceof Fragment)) return lost.node;
  return node.replace(lost.from - 1, lost.to - 1, new Slice(lost.node, 0, 0));
}

/**
 * A block that somebody deleted comes back when at least this many letters were written in it unseen (as with Yjs). One
 * that was empty does with a single letter: whoever took it away took nothing.
 */
const WORTH_KEEPING = 12;

/** How often these words are on the page now, before both, with this side, and with the one that deleted. */
type Pages = (words: string) => readonly [now: number, base: number, side: number, other: number];

function pagesOf(doc: ProseNode, side: Blocks, { docs, mine }: Sides): Pages {
  const [own, other] = side === mine ? [docs.mine, docs.theirs] : [docs.theirs, docs.mine];
  let pages: readonly string[] | null = null; // only when a line went: this is the whole text
  return (words) => {
    pages ??= [doc, docs.base, own, other].map((page) =>
      page.textBetween(0, page.content.size, "\n", "\ufffc"),
    );
    const [now = 0, base = 0, wrote = 0, there = 0] = pages.map(
      (page) => page.split(words).length - 1,
    );
    return [now, base, wrote, there];
  };
}

/** Did this side write that much in a block the other side deleted, and is it nowhere on the page now? */
function isWorthKeeping(id: string, side: Blocks, base: Blocks, pages: Pages): boolean {
  const line = lineOf(side.get(id)?.node)?.node;
  const was = lineOf(base.get(id)?.node)?.node;
  const change = line && was && changeOf(was.content, line.content);
  if (!change || change.newTo - change.from < (was.content.size > 0 ? WORTH_KEEPING : 1))
    return false;
  const words = line.textBetween(change.from, change.newTo);
  if (!words) return true;
  // The page may have had the same words before: they came along only when they are there that much more often.
  const [now, before, wrote, other] = pages(words);
  return now < other + Math.max(1, wrote - before);
}

/** Is this new item only the end of the line before it, which an Enter broke, and is that line gone? */
function isOnlyTheEnd({ node, previous }: Entry, side: Blocks, base: Blocks, now: Blocks): boolean {
  const [line, more] = inside(node).filter((n) => n.isTextblock);
  if (!line || more || !previous) return false;
  const before = inside(side.get(previous)?.node).findLast((n) => n.isTextblock);
  const id = before ? idOf(before) : null;
  const was = id === null || now.has(id) ? undefined : base.get(id)?.node;
  return was !== undefined && wordsOf(was).endsWith(wordsOf(line));
}

/** Is there something in this new block that its writer wrote, and not only the end of a line they broke? */
function isWritten(block: Entry, side: Blocks, base: Blocks, now: Blocks): boolean {
  const { node } = block;
  if (isOnlyTheEnd(block, side, base, now)) return false;
  if (!node.isTextblock) {
    let found = false;
    node.descendants((child) => {
      found ||= child.isLeaf;
    });
    return found || node.isLeaf;
  }
  const words = node.textContent;
  if (!words) return node.content.size > 0;
  let line = block.previous;
  while (line && !base.has(line)) line = side.get(line)?.previous ?? null;
  const was = line ? lineOf(base.get(line)?.node)?.node.textContent : undefined;
  if (!line || !was) return true;
  if (was.includes(words)) return false;
  const left = lineOf(side.get(line)?.node)?.node.textContent ?? "";
  const end = was.startsWith(left) ? was.slice(left.length) : "";
  return !end || !words.endsWith(end) || words.length - end.length >= WORTH_KEEPING;
}

/** Do all the blocks that were in this one stand somewhere else on the page? Then it would only write them twice. */
function isEmptied(node: ProseNode, now: Blocks): boolean {
  let [inside, here] = [0, 0];
  node.descendants((child) => {
    const id = child.isTextblock ? idOf(child) : null;
    if (id === null) return;
    inside++;
    if (now.has(id)) here++;
  });
  return inside > 0 && inside === here;
}

/** Blocks either side added, or both still have, that the rebase left out: back beside the one they followed. */
function bringBack(doc: ProseNode, now: Blocks, sides: Sides): Edit[] {
  const { base, mine, theirs } = sides;
  const edits: Edit[] = [];
  const isDeleted = (id: string): boolean => base.has(id) && !(mine.has(id) && theirs.has(id));
  const handled = new Set<string>(now.keys());
  /** Behind what it followed; a container of that may be gone, then behind the last of its lines that is here. */
  const placeOf = (block: Entry, side: Blocks): { from: number; follows: boolean } => {
    const after = ({ pos, node }: Entry) => ({ from: pos + node.nodeSize, follows: true });
    for (let id = block.previous; id; id = side.get(id)?.previous ?? null) {
      const beside = now.get(id);
      if (beside) return after(beside);
    }
    for (let id = block.previous; id; id = side.get(id)?.previous ?? null) {
      const lines = inside(side.get(id)?.node).flatMap((n) => now.get(idOf(n) ?? "") ?? []);
      const last = lines.at(-1);
      if (last) return after(last);
    }
    const container = block.parent ? now.get(block.parent) : undefined;
    return { from: container ? container.pos + 1 : 0, follows: false };
  };
  /** At its place, or below what is around it when it cannot stand in there (a line of a row that went). */
  const put = (place: number, node: ProseNode, isFree = false): boolean => {
    let $from = doc.resolve(place);
    for (;;) {
      const fits = fitted(node, $from, isFree);
      if (fits) {
        edits.push({ from: $from.pos, to: $from.pos, node: fits });
        return true;
      }
      if ($from.depth === 0) return false;
      $from = doc.resolve($from.after());
    }
  };
  /** The line alone where the blocks around it went too, or with those of them it cannot stand without. */
  const putAlone = (id: string, block: Entry, side: Blocks): void => {
    handled.add(id);
    let top = block;
    for (let up = block.parent; up && !now.has(up); up = top.parent) {
      const around = side.get(up);
      if (!around) break;
      top = around;
    }
    const own = placeOf(block, side);
    const { from } = placeOf(top, side);
    if ((own.follows && put(own.from, block.node, true)) || put(from, block.node)) {
      comesWhole(block.node);
      return;
    }
    const pages = pagesOf(doc, side, sides);
    // What stands elsewhere, and what the other side took away on purpose.
    const rest = without(top.node, (node) => {
      const one = idOf(node);
      if (one === null) return false;
      return now.has(one) || (isDeleted(one) && !isWorthKeeping(one, side, base, pages));
    });
    put(from, rest);
    comesWhole(rest);
  };
  const comesWhole = (node: ProseNode): void => {
    for (const one of [node, ...inside(node)]) {
      const id = idOf(one);
      if (id) handled.add(id);
    }
  };
  for (const side of [mine, theirs]) {
    const pages = pagesOf(doc, side, sides);
    for (const [id, block] of side) {
      if (handled.has(id)) continue;
      if (isDeleted(id)) {
        if (isWorthKeeping(id, side, base, pages)) putAlone(id, block, side); // one side deleted it
        continue;
      }
      if (block.parent && !now.has(block.parent)) {
        // Its container went. What is new in there was never seen by whoever deleted that.
        if (!base.has(id) && isWritten(block, side, base, now) && !isEmptied(block.node, now))
          putAlone(id, block, side);
        continue;
      }
      handled.add(id);
      if (isEmptied(block.node, now)) continue;
      put(placeOf(block, side).from, whole(id, block.node, sides));
      comesWhole(block.node);
    }
  }
  return edits;
}

/** What this line of the page says when it holds what both sides wrote in it, and nothing else. */
function ownWords(id: string, { base, mine, theirs }: Sides): readonly string[] {
  const [was, m, t] = [base, mine, theirs].map((side) => lineOf(side.get(id)?.node)?.node);
  if (!was || !m || !t) return [wordsOf(m ?? t ?? was)];
  // Where both wrote at one place, either may stand first.
  return [mergeBlock(was, m, t), mergeBlock(was, t, m)].map(wordsOf);
}

/**
 * A new line came back as a block of its own (`edits`). The rebase knew no place for it and had put what was written in
 * it behind the line it followed: it goes there, or it would be on the page twice. Only where that line says exactly
 * what both wrote in it and this piece: the same words may stand in it for a reason.
 */
function takeOut(now: Blocks, sides: Sides, edits: readonly Edit[]): Edit[] {
  const { base } = sides;
  const came = edits
    .flatMap(({ node }) => (node ? [...inside(node), node] : []))
    .filter((line): line is ProseNode => !(line instanceof Fragment) && line.isTextblock)
    .filter((line) => line.content.size > 0 && !base.has(idOf(line) ?? ""))
    .map(wordsOf);
  if (came.length === 0) return [];
  const out: Edit[] = [];
  for (const [id, { node, pos }] of now) {
    if (!node.isTextblock || !base.has(id)) continue;
    for (const { from, to } of piecesIn(wordsOf(node), ownWords(id, sides), came)) {
      const edit = { from: pos + 1 + from, to: pos + 1 + to, node: null };
      if (!edits.some((e) => e.from < edit.to && e.to > edit.from)) out.push(edit);
    }
  }
  return out;
}

/**
 * Put back what a rebase overwrote (EC-SRT-09). Operational transform drops an edit inside a range that another step
 * replaced: one person sorts a list while another types in it, and the typing is gone on both screens; two people who
 * move one block get two of it. Blocks keep their ids through a sort or a move, so both are recognizable:
 *
 *  - a block that holds one side's text only gets the other side's as well;
 *  - a block either side added, or both still have, is put back beside the one it followed;
 *  - of a block that is there twice, one copy goes;
 *  - a block that one side deleted stays away, unless the other had written a lot in it meanwhile.
 *
 * `merged` is the document as the rebase left it, `state` the editor's (the id plugin has given second copies a new id).
 * Returns the repair on top of `state`, or `null` when nothing was lost.
 */
export function restoreLostEdits(
  before: EditorState,
  merged: ProseNode,
  state: EditorState,
  docs: RebaseDocs,
): Transaction | null {
  const [base, mine, theirs] = [index(docs.base), index(docs.mine), index(docs.theirs)];
  const now = index(state.doc);
  const sides = {
    docs,
    base,
    mine,
    theirs,
    now,
    along: cameAlong(now, base, mine, theirs),
    twice: new Map(),
  };
  const edits = dropCopies(merged, state.doc, now, sides);
  const tr = state.tr;
  // A block gets its id in a second step, and that one can lose its place in a rebase. As a change of ours it gets one.
  state.doc.descendants((node, pos) => {
    if (node.attrs["id"] === null) tr.setNodeAttribute(pos, "id", null);
  });
  for (const [id, { node, pos }] of now) {
    if (!node.isTextblock) restoreAttrs(tr, id, { node, pos }, sides);
    const lost = lostIn(id, { node, pos }, sides);
    if (lost) edits.push(lost);
  }
  edits.push(...bringBack(state.doc, now, sides));
  edits.push(...takeOut(now, sides, edits));
  const caret = caretIn(before);
  const line = caret && now.get(caret.id);
  const isRewritten =
    line != null && edits.some((e) => e.from <= line.pos + line.node.nodeSize && e.to >= line.pos);
  // From the end, so earlier positions stay valid; at one position the block that starts there first, then what goes
  // before it, in order.
  const order = edits
    .map((e, i) => ({ ...e, i }))
    .sort((a, b) => b.from - a.from || b.to - a.to || b.i - a.i);
  for (const e of order) putAgain(tr, e);
  const old = caret && sides.base.get(caret.id)?.node;
  const isMine = caret !== null && !old?.eq(caret.line);
  const selection = line && old ? caretAfter(caret, state, tr.doc, { isRewritten, isMine }) : null;
  if (selection) tr.setSelection(selection);
  return tr.docChanged || tr.selectionSet ? tr.setMeta("addToHistory", false) : null;
}
