import { changedRanges } from "../../internal/changed-ranges.ts";
import {
  AttrStep,
  Decoration,
  DecorationSet,
  type EditorView,
  type PluginKey,
  type ProseNode,
  type Transaction,
} from "../../kernel/index.ts";
import { codeTokens } from "./grammar.ts";

export {
  CODE_LANGUAGES,
  type CodeKind,
  type CodeToken,
  codeLanguage,
  codeTokens,
  guessLanguage,
} from "./grammar.ts";

/** The colors of every code block of a document. */
export interface CodeColors {
  readonly set: DecorationSet;
  /** Words were composed that are not colored yet. */
  readonly late: boolean;
  /** The colors after an edit. */
  readonly follow: (tr: Transaction) => CodeColors;
}

const colors = (set: DecorationSet, late = false): CodeColors => {
  const now: CodeColors = { set, late, follow: (tr) => recolor(tr, now) };
  return now;
};

const paint = (node: ProseNode, pos: number): Decoration[] =>
  codeTokens(node.textContent, node.attrs["language"]).map((t) =>
    Decoration.inline(pos + 1 + t.from, pos + 1 + t.to, { class: `satrain-code-${t.kind}` }),
  );

/** Color the text of an element that is not edited (exported HTML in a page). */
export function paintCode(el: HTMLElement, language: string | null): void {
  const text = el.textContent ?? "";
  const parts: (string | Node)[] = [];
  let at = 0;
  for (const { from, to, kind } of codeTokens(text, language)) {
    const span = el.ownerDocument.createElement("span");
    span.className = `satrain-code-${kind}`;
    span.textContent = text.slice(from, to);
    parts.push(text.slice(at, from), span);
    at = to;
  }
  if (parts.length > 0) el.replaceChildren(...parts, text.slice(at));
}

/** Color every code block of a document (once, when these colors have loaded). */
function colorAll(doc: ProseNode): CodeColors {
  const all: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) all.push(...paint(node, pos));
    return !node.isTextblock && !node.isLeaf;
  });
  return colors(DecorationSet.create(doc, all));
}

/**
 * Follow an edit: only the code blocks it touched are read again. While an input method composes, the colors only move
 * along (taking apart the text under it would end the composition); they are made right by the edit after it.
 */
function recolor(tr: Transaction, now: CodeColors): CodeColors {
  if (!tr.docChanged) return now;
  let set = now.set.map(tr.mapping, tr.doc);
  if (tr.getMeta("composition") !== undefined) return colors(set, true);
  if (now.late) return colorAll(tr.doc);
  const ranges = changedRanges(tr);
  // A language chosen changes an attribute and no text: its step says where, and maps nothing.
  tr.steps.forEach((step, i) => {
    if (step instanceof AttrStep) {
      const at = tr.mapping.slice(i + 1).map(step.pos);
      ranges.push([at, at + 1]);
    }
  });
  const done = new Set<number>();
  for (const [from, to] of ranges)
    tr.doc.nodesBetween(from, Math.min(to, tr.doc.content.size), (node, pos) => {
      if (node.type.spec.code && !done.has(pos)) {
        done.add(pos);
        set = set.remove(set.find(pos, pos + node.nodeSize)).add(tr.doc, paint(node, pos));
      }
      return !node.isTextblock && !node.isLeaf;
    });
  return colors(set);
}

/** Color an editor's code from now on (called by each code block that is drawn; the first one does it). */
export function startColors(
  view: EditorView,
  block: HTMLElement,
  key: PluginKey<CodeColors | null>,
): void {
  if (!block.isConnected || key.getState(view.state)) return;
  const refresh = (): void => {
    if (!view.isDestroyed)
      view.dispatch(
        view.state.tr.setMeta(key, colorAll(view.state.doc)).setMeta("addToHistory", false),
      );
  };
  // Words an input method composed get their colors when it is done with them.
  view.dom.addEventListener("compositionend", () => {
    if (key.getState(view.state)?.late) setTimeout(refresh, 50);
  });
  refresh();
}
