import { strongDir } from "../../internal/lazy-marks.ts";
import type { ProseNode } from "../../kernel/index.ts";
import { FORWARD, isAddress, TEXT } from "./forward-runs.ts";

/**
 * How a document reads: what the stylesheet alone would lay out the wrong way. The editor (`dir-auto-marks.ts`) and
 * static pages (`static-reading.ts`) both ask here, so a saved page reads as it was written.
 */

/** From where to where, in the content of a text block. */
export type Run = readonly [from: number, to: number];

/** The runs of a right-to-left text block that read from the left. */
function forwardRuns(block: ProseNode): readonly Run[] {
  const out: Run[] = [];
  block.forEach((node, at) => {
    const { text } = node;
    if (!text) return;
    if (isAddress(node)) out.push([at, at + text.length]);
    else
      for (const { index, 0: run } of text.matchAll(FORWARD))
        out.push([at + index, at + index + run.length]);
  });
  return out;
}

/** The way a line reads. */
export type Dir = "rtl" | "ltr";

/** Blocks with something of their own at their start: a marker, a bar, a sign, an arrow. It stands by their first words. */
const LED = /^(bulletList|orderedList|taskList|listItem|taskItem|blockquote|callout|toggle)$/;
/** Side-by-side parts: the one before says nothing about the next, and nothing about the block after them all. */
const PART = /^(tableCell|tableHeader|column)$/;
const PARTS = /^(table|columns)$/;

/** How the letters of a text block read. */
interface Letters {
  /** The first strong letter, `null` while the block has none (atoms are isolated: they say nothing). */
  readonly dir: Dir | null;
  /** A line has no letter of its own while every line that has one reads the same way: all lines go that way. */
  readonly whole: boolean;
  /** No line reads against another. */
  readonly one: boolean;
}

/** Part of a text block (offsets in its content) that is typed for an open menu (`/he`): not words of the page yet. */
export interface Asked {
  readonly node: ProseNode;
  readonly from: number;
  readonly to: number;
}

function read(node: ProseNode, asked: Asked | null): Letters {
  const lines: (Dir | null)[] = [null];
  const { from, to } = asked ?? { from: Number.POSITIVE_INFINITY, to: Number.POSITIVE_INFINITY };
  node.forEach((child, at) => {
    if (child.type.name === "hardBreak") lines.push(null);
    else if (child.isText) {
      const text = child.text ?? "";
      lines[lines.length - 1] ??= strongDir(
        text.slice(0, Math.max(0, from - at)) + text.slice(Math.max(0, to - at)),
      );
    }
  });
  const dir = lines.find((line) => line !== null) ?? null;
  const one = lines.every((line) => line === null || line === dir);
  return { dir, whole: lines.includes(null) && one, one };
}

/** The direction somebody set on this block. */
export const own = (node: ProseNode): Dir | null => {
  const dir: unknown = node.attrs["dir"];
  return dir === "rtl" || dir === "ltr" ? dir : null;
};

/** Attributes of an element. */
export type Attrs = Readonly<Record<string, string>>;

/** Who draws what a walk finds. */
export interface Marks {
  /** This block says how it reads. */
  block(pos: number, node: ProseNode, attrs: Attrs): void;
  /** These parts of a text block (offsets in its content, which starts at `start`) read from the left. */
  runs(start: number, node: ProseNode, runs: readonly Run[]): void;
}

const attrsOf = (dir: Dir, whole = false): Attrs => ({
  "data-auto-dir": dir,
  ...(whole ? { "data-auto-lines": "" } : {}),
});

/** No text block holds the caret. */
export const NONE: number = Number.NEGATIVE_INFINITY;

/**
 * One editor's reading of its document. Every walk hands on `flow`, the way the text so far reads: a block with no
 * letter follows it, and it starts as the page's (`null`: not known, a static page does not know what is around it).
 */
export class Reader {
  readonly #letters = new WeakMap<ProseNode, Letters>();
  readonly #runs = new WeakMap<ProseNode, readonly Run[]>();
  /** Mark every text block that reads against what is around it, not only where the caret is. */
  readonly #against: boolean;
  #asked: Asked | null = null;

  constructor(against: boolean) {
    this.#against = against;
  }

  /** An open menu's words, or `null`. Returns whether the same text reads differently now (the menu was closed). */
  ask(asked: Asked | null): boolean {
    const before = this.#asked;
    this.#asked = asked;
    if (asked) this.#letters.delete(asked.node);
    if (before) this.#letters.delete(before.node);
    return before !== null && asked === null;
  }

  letters(node: ProseNode): Letters {
    let found = this.#letters.get(node);
    if (!found) {
      found = read(node, this.#asked?.node === node ? this.#asked : null);
      this.#letters.set(node, found);
    }
    return found;
  }

  /** How the first line of a list, an item, a quote, a callout or a toggle reads. */
  #first(node: ProseNode, flow: Dir | null): Dir | null {
    const child = node.firstChild;
    if (own(node) ?? !child) return own(node) ?? flow;
    if (TEXT.test(child.type.name)) return own(child) ?? this.letters(child).dir ?? flow;
    return LED.test(child.type.name) ? this.#first(child, flow) : flow;
  }

  /**
   * The marks `node` (at `pos`) and its content need, added to `out`; returns the flow after it. `around` is the
   * `direction` the node inherits in the DOM. `head` is the position before the text block the caret is in.
   */
  walk(
    node: ProseNode,
    pos: number,
    flow: Dir | null,
    around: Dir | null,
    out: Marks,
    head: number = NONE,
  ): Dir | null {
    const name = node.type.name;
    if (TEXT.test(name)) return this.#text(node, pos, flow, around, out, head === pos);
    if (node.isTextblock || node.isLeaf) return flow; // code reads left to right whatever is around it
    let context = own(node) ?? around;
    if (!own(node) && LED.test(name)) {
      const inside = this.#first(node, flow);
      // In a list that does not say how it reads, an item cannot read against it.
      if (inside && inside !== around && (around || !/Item$/.test(name))) {
        out.block(pos, node, attrsOf(inside));
        context = inside;
      }
    }
    let next = own(node) ?? (PART.test(name) ? context : flow);
    node.forEach((child, offset) => {
      next = this.walk(child, pos + 1 + offset, next, context, out, head);
    });
    return PARTS.test(name) ? flow : next;
  }

  #text(
    node: ProseNode,
    pos: number,
    flow: Dir | null,
    around: Dir | null,
    out: Marks,
    caret: boolean,
  ): Dir | null {
    const { dir, whole, one } = this.letters(node);
    const way = own(node) ?? dir ?? flow;
    let parts = false;
    if (way !== "ltr") {
      let runs = this.#runs.get(node);
      if (!runs) {
        runs = forwardRuns(node);
        this.#runs.set(node, runs);
      }
      parts = node.childCount > 1 || runs.length > 0;
      if (runs.length > 0) out.runs(pos + 1, node, runs);
    }
    if (node.attrs["dir"] != null) return way;
    if (!way) {
      // No letter so far and nothing known of the page: the line goes the way of whatever is around it.
      if (node.content.size > 0) out.block(pos, node, { "data-auto-lines": "" });
      return null;
    }
    // Left alone, a line with no letter is laid out left to right, and an empty block (its line is not seen unless it
    // holds the caret or a toggle's hint) the way it inherits.
    // One that is typed for a menu has letters that would send it the other way, so it always says its own.
    const needed =
      !dir && this.#asked?.node === node
        ? true
        : dir
          ? caret ||
            (whole && dir === "rtl") ||
            // An indent stands where the line starts, also before the caret comes into it (EC-BID-18).
            ((this.#against || node.attrs["indent"]) && (around ? way !== around : way === "rtl"))
          : node.content.size
            ? way === "rtl" || (caret && around === "rtl")
            : way !== around && (caret || node.type.name === "toggleSummary");
    // With `plaintext`, Safari draws the caret at the start of the line after a space that follows code or a link.
    if (needed) out.block(pos, node, attrsOf(way, whole || (one && parts)));
    return way;
  }
}
