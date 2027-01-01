import { COMMON_LOSSY } from "../io/content-engine.ts";
import { Fragment, type ProseMark, type ProseNode } from "../kernel/index.ts";
import { diffText } from "../versions/diff.ts";

/** Marks that Markdown carries: these are the model's to set. Every other mark follows its words. */
// module-state-ok: immutable list of names
const WRITTEN: ReadonlySet<string> = new Set(["bold", "italic", "strike", "code", "link"]);

interface Flat {
  readonly text: string;
  /** Per character: the marks that Markdown cannot say. */
  readonly marks: readonly (readonly ProseMark[])[];
}

function flatten(nodes: readonly ProseNode[]): Flat {
  let text = "";
  const marks: (readonly ProseMark[])[] = [];
  const add = (words: string, own: readonly ProseMark[]): void => {
    text += words;
    for (let i = 0; i < words.length; i++) marks.push(own);
  };
  const walk = (node: ProseNode): void => {
    if (node.isInline) {
      const own = node.marks.filter((m) => !WRITTEN.has(m.type.name));
      add(node.isText ? (node.text ?? "") : "\ufffc", own);
      return;
    }
    if (text !== "" && node.isTextblock) add("\n", []);
    node.forEach(walk);
  };
  nodes.forEach(walk);
  return { text, marks };
}

/** The marks that all of these characters have (spaces do not count). */
function shared(flat: Flat, from: number, to: number): readonly ProseMark[] {
  let common: readonly ProseMark[] | null = null;
  for (let i = from; i < to; i++) {
    if (/\s/.test(flat.text[i] ?? "")) continue;
    const here = flat.marks[i] ?? [];
    common = common ? common.filter((m) => m.isInSet(here)) : here;
  }
  return common ?? [];
}

/**
 * Markdown knows nothing of colors, underlines or comments, so an answer comes back without them. Give them to the
 * words that stayed, and to the words that took the place of words that had them.
 */
export function carryMarks(
  before: readonly ProseNode[],
  after: readonly ProseNode[],
): readonly ProseNode[] {
  const old = flatten(before);
  if (old.marks.every((m) => m.length === 0)) return after;
  const fresh = flatten(after);
  const extra: (readonly ProseMark[])[] = fresh.marks.map(() => []);
  const ops = diffText(old.text, fresh.text);
  let i = 0;
  let j = 0;
  for (let n = 0; n < ops.length; ) {
    const op = ops[n];
    if (op?.op === "equal") {
      for (let k = 0; k < op.text.length; k++) extra[j + k] = old.marks[i + k] ?? [];
      i += op.text.length;
      j += op.text.length;
      n++;
      continue;
    }
    // Everything up to the next equal words is one exchange.
    let gone = 0;
    let come = 0;
    for (; n < ops.length && ops[n]?.op !== "equal"; n++) {
      const size = ops[n]?.text.length ?? 0;
      if (ops[n]?.op === "delete") gone += size;
      else come += size;
    }
    // Added words belong to what is on both sides of them; words that replace others to what those had.
    const next = old.marks[i] ?? [];
    const own =
      gone > 0
        ? shared(old, i, i + gone)
        : (old.marks[i - 1] ?? []).filter((mark) => mark.isInSet(next));
    for (let k = 0; k < come; k++) extra[j + k] = own;
    i += gone;
    j += come;
  }
  let at = 0;
  let started = false;
  const dress = (node: ProseNode, parent: ProseNode | null): readonly ProseNode[] => {
    if (node.isInline) {
      const size = node.isText ? (node.text ?? "").length : 1;
      const out: ProseNode[] = [];
      const wear = (piece: ProseNode, marks: readonly ProseMark[]): void => {
        const all = marks.reduce((set, m) => m.addToSet(set), piece.marks);
        out.push(piece.mark(parent ? parent.type.allowedMarks(all) : all));
      };
      if (!node.isText) wear(node, extra[at] ?? []);
      else
        for (let from = 0, to = 1; from < size; to++) {
          if (to < size && extra[at + to] === extra[at + from]) continue;
          wear(node.cut(from, to), extra[at + from] ?? []);
          from = to;
        }
      at += size;
      started = true;
      return out;
    }
    if (started && node.isTextblock) at++; // the line break between two blocks
    const children: ProseNode[] = [];
    node.forEach((c) => {
      children.push(...dress(c, node));
    });
    return [node.copy(Fragment.from(children))];
  };
  return after.flatMap((node) => dress(node, null));
}

/** Not the direction and the language: a translation has its own. */
const KEEPS: readonly string[] = COMMON_LOSSY.filter((key) => key !== "dir" && key !== "lang"); // module-state-ok: immutable list of names

const sameShape = (a: readonly ProseNode[], b: readonly ProseNode[]): boolean =>
  a.length === b.length && a.every((n, i) => n.type === b[i]?.type);

/**
 * An answer with the same blocks as before keeps what Markdown cannot say about them: their id, alignment, colors,
 * indent.
 */
export function carryAttrs(
  before: readonly ProseNode[],
  after: readonly ProseNode[],
): readonly ProseNode[] {
  if (!sameShape(before, after)) return after;
  return after.map((node, i) => {
    const old = before[i];
    if (!old || node.isText) return node;
    const attrs: Record<string, unknown> = { ...node.attrs };
    for (const key of KEEPS) if (key in attrs) attrs[key] = old.attrs[key] ?? attrs[key];
    const content = node.isTextblock
      ? node.content
      : Fragment.from([...carryAttrs(old.children, node.children)]);
    return node.type.create(attrs, content, node.marks);
  });
}
