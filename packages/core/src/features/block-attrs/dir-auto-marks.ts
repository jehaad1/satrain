import {
  Decoration,
  DecorationSet,
  type EditorState,
  type EditorView,
  type ProseNode,
} from "../../kernel/index.ts";
import { currentTrigger } from "../behaviors/triggers.ts";
import { type Asked, type Attrs, type Dir, type Marks, NONE, own, Reader } from "./reading.ts";

/** Marks as decorations. The attributes are the `spec` too, so a block's own mark can be put back after an edit. */
const into = (out: Decoration[]): Marks => ({
  block: (pos, node, attrs) =>
    void out.push(Decoration.node(pos, pos + node.nodeSize, attrs, attrs)),
  runs: (start, _node, runs) => {
    for (const [from, to] of runs)
      out.push(Decoration.inline(start + from, start + to, { nodeName: "bdi", dir: "ltr" }));
  },
});

/** A block of the page with marks: its own and those of what it holds (positions from its content's start). */
interface Marked {
  readonly at: number;
  readonly size: number;
  readonly own: Attrs | null;
  readonly inner: DecorationSet | null;
}

/** Sort what a walk of `node` from position -1 found into its own mark and the rest. */
function marked(node: ProseNode, at: number, found: readonly Decoration[]): Marked | null {
  if (!found.length) return null;
  const own = found.find((deco) => deco.from === -1);
  const rest = found.filter((deco) => deco !== own);
  return {
    at,
    size: node.nodeSize,
    own: own?.spec ?? null,
    inner: rest.length ? DecorationSet.create(node, rest) : null,
  };
}

// as-ok: the constructor is not in the typings; `dir-auto-speed.test.ts` compares the result with `DecorationSet.create`.
const FromParts = DecorationSet as unknown as new (
  local: readonly Decoration[],
  children: readonly (number | DecorationSet)[],
) => DecorationSet;

/**
 * The same as `DecorationSet.create(doc, …)` for marks already sorted by block. ProseMirror asks a set for the marks
 * inside every block of the page on every key, and the stock answer reads the whole list each time: blocks times marks,
 * half of a keystroke's script at 20,000 blocks. This one looks the block up.
 */
class MarkSet extends FromParts {
  readonly #inside = new Map<number, DecorationSet>();

  constructor(blocks: readonly Marked[]) {
    const inside = blocks.filter((b) => b.inner);
    super(
      blocks.flatMap((b) => (b.own ? [Decoration.node(b.at, b.at + b.size, b.own, b.own)] : [])),
      inside.flatMap((b) => (b.inner ? [b.at, b.at + b.size, b.inner] : [])),
    );
    for (const b of inside) if (b.inner) this.#inside.set(b.at, b.inner);
  }

  override forChild(offset: number): DecorationSet {
    return this.#inside.get(offset) ?? DecorationSet.empty;
  }
}

/** What is typed for the open menu, in the text block whose content starts at `start`. */
function askedAt(state: EditorState, start: number): Asked | null {
  const open = currentTrigger(state);
  return open
    ? { node: state.selection.$head.parent, from: open.from - start, to: open.to - start }
    : null;
}

/** What is known about a document: its marks, by block, and the flow after each of its blocks. */
interface Reading {
  readonly doc: ProseNode;
  readonly page: Dir;
  readonly after: readonly (Dir | null)[];
  readonly blocks: readonly Marked[];
}

/**
 * Read `doc`, from what is known about an earlier one: only the blocks that differ are walked, then those after them
 * for as long as the flow they get is a new one. Finding them compares references, once per block.
 */
function reread(reader: Reader, doc: ProseNode, page: Dir, old: Reading | null): Reading {
  const known = old?.page === page ? old : null;
  const before = known?.doc;
  const count = doc.childCount;
  const oldCount = before?.childCount ?? 0;
  const shared = Math.min(count, oldCount);
  let start = 0;
  let from = 0;
  while (start < shared && doc.child(start) === before?.child(start))
    from += doc.child(start++).nodeSize;
  let same = 0;
  while (
    same < shared - start &&
    doc.child(count - 1 - same) === before?.child(oldCount - 1 - same)
  )
    same++;

  const found: Marked[] = [];
  const walked: (Dir | null)[] = [];
  let flow: Dir | null = known?.after[start - 1] ?? page;
  let to = from;
  let i = start;
  for (; i < count; i++) {
    if (i >= count - same && flow === (known?.after[i - 1 + oldCount - count] ?? page)) break;
    const node = doc.child(i);
    const inside: Decoration[] = [];
    flow = reader.walk(node, -1, flow, page, into(inside));
    walked.push(flow);
    const block = marked(node, to, inside);
    if (block) found.push(block);
    to += node.nodeSize;
  }
  if (!known) return { doc, page, after: walked, blocks: found };
  const moved = doc.content.size - known.doc.content.size;
  return {
    doc,
    page,
    after: [...known.after.slice(0, start), ...walked, ...known.after.slice(i + oldCount - count)],
    blocks: [
      ...known.blocks.filter((b) => b.at < from),
      ...found,
      ...known.blocks.filter((b) => b.at >= to - moved).map((b) => ({ ...b, at: b.at + moved })),
    ],
  };
}

/**
 * Safari puts the space a wrapped line ends with at the end of the block's `direction`, not of the line's own: every
 * wrapped line of an Arabic paragraph in a Latin page stood one space short of the edge, until the caret came into it
 * (EC-BID-14). There every block that reads against what is around it says so.
 */
function hangsSpacesWrong(view: EditorView): boolean {
  const { CSS } = view.dom.ownerDocument.defaultView ?? {};
  return CSS?.supports?.("font", "-apple-system-body") ?? false;
}

/**
 * The marks of one editor's document (see `dir-auto.ts`): the text block the selection's head is in, and the blocks
 * the stylesheet alone would lay out the wrong way.
 */
export function directionMarks(view: EditorView): (state: EditorState) => DecorationSet {
  const reader = new Reader(hangsSpacesWrong(view));
  let last: Reading | null = null;
  let caret = NONE;
  let set = DecorationSet.empty;
  let query = "";
  return (state) => {
    const { doc, selection } = state;
    const page = own(doc) ?? (view.dom.dir === "rtl" ? "rtl" : "ltr");
    const { $head } = selection;
    const head = $head.parent.isTextblock ? $head.before() : NONE;
    const asked = head === NONE ? null : askedAt(state, head + 1);
    const now = asked ? `${asked.from} ${asked.to}` : "";
    if (last?.doc === doc && last.page === page && caret === head && query === now) return set;
    if ((now || query) && reader.ask(asked) && last?.doc === doc) last = null;
    query = now;
    if (last?.doc !== doc || last.page !== page) last = reread(reader, doc, page, last);
    caret = head;
    let { blocks } = last;
    if (head !== NONE) {
      // The block around the caret is walked again with the caret in it.
      const index = $head.index(0);
      const at = $head.before(1);
      const node = doc.child(index);
      const found: Decoration[] = [];
      reader.walk(node, -1, last.after[index - 1] ?? page, page, into(found), head - at - 1);
      const block = marked(node, at, found);
      blocks = [
        ...blocks.filter((b) => b.at < at),
        ...(block ? [block] : []),
        ...blocks.filter((b) => b.at > at),
      ];
    }
    set = blocks.length ? new MarkSet(blocks) : DecorationSet.empty;
    return set;
  };
}
