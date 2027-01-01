import type { ProseNode } from "../../kernel/index.ts";
import { rowsOf } from "../math/rows.ts";
import { type Attrs, type Dir, own, Reader } from "./reading.ts";

/** What a page drawn without an editor says about one block. */
export interface BlockReading {
  /** Attributes for its element. */
  readonly attrs?: Attrs;
  /** It reads from the right: phone numbers, amounts and addresses in it are sealed off. */
  readonly rtl?: boolean;
  /** Changes its finished HTML: what stands around or in it on a page to look at. */
  readonly wrap?: (html: string) => string;
}

/** How each block of one document reads. */
export type Reading = (node: ProseNode) => BlockReading | undefined;

/** A table wider than the page scrolls in this box, which also holds its distance from its neighbors. */
const inScroller = (html: string): string => `<div class="tableWrapper">${html}</div>`;

/**
 * An equation keeps the room it will take (`math.css`), so the lines under it stay when it is drawn. A `style` attribute
 * would be refused by a strict policy (EC-SEC-07), so its rows are said in an attribute of ours.
 */
const inRoom = (html: string): string =>
  html
    .replace(
      ">",
      ` data-waiting=""><div class="satrain-math__out" data-rows="${rowsOf(html.slice(html.indexOf("<code>")))}">`,
    )
    .replace(/<\/div>$/, "</div></div>");

/** By the name of a block. */
const WRAPS: Readonly<Record<string, (html: string) => string>> = {
  mathBlock: inRoom,
  table: inScroller,
};

/**
 * For `engine.toHTML(json, { reading: readingFor(dir) })`: the blocks say how they read, as they do in the editor, so a
 * page shown with the stylesheet stands as it was written: phone numbers, lines without a letter, the side of a list's
 * markers and of a quote's bar. `<Content>` does this by itself. `dir` is the direction of what is around the page, when
 * it is known. Nothing of it is read back by an import.
 *
 * @example
 * const html = engine.toHTML(json, { reading: readingFor("rtl") });
 * @since 0.1.0
 */
export function readingFor(dir?: Dir | null): (doc: ProseNode) => Reading {
  return (doc) => {
    const found = new Map<ProseNode, BlockReading>();
    const page = own(doc) ?? dir ?? null;
    new Reader(true).walk(doc, -1, page, page, {
      block: (_pos, node, attrs) => void found.set(node, { ...found.get(node), attrs }),
      runs: (_start, node) => void found.set(node, { ...found.get(node), rtl: true }),
    });
    return (node) => {
      const wrap = WRAPS[node.type.name];
      return wrap ? { ...found.get(node), wrap } : found.get(node);
    };
  };
}
