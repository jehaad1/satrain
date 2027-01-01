import { type LazyChunk, lazyChunk } from "../../internal/lazy-chunk.ts";
import { type EditorView, Plugin, PluginKey, type ProseNode } from "../../kernel/index.ts";
import type { CodeColors } from "./colors.ts";

/**
 * The colors of code: fetched by the first code block that is drawn (tests load it up front).
 *
 * @example
 * await codeColorsChunk.load();
 * @since 0.1.0
 */
export const codeColorsChunk: LazyChunk<typeof import("./colors.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./colors.ts"),
);

const key = /* @__PURE__ */ new PluginKey<CodeColors | null>("satrainCodeColors");

/** Holds the colors of the code blocks; nothing until the chunk is here and hands them over. */
export const codeColorsPlugin = (): Plugin<CodeColors | null> =>
  new Plugin<CodeColors | null>({
    key,
    state: {
      init: () => null,
      apply: (tr, now) => tr.getMeta(key) ?? now?.follow(tr) ?? null,
    },
    props: { decorations: (state) => key.getState(state)?.set },
  });

interface CodeViewProps {
  readonly node: ProseNode;
  readonly editor: {
    readonly options: { readonly element?: HTMLElement | null };
    readonly view: EditorView;
  };
}

/** A code block in the editor: the code, in a box that also holds its tools (language, copy) once they are wanted. */
export function codeView({ node, editor }: CodeViewProps): {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  update(next: ProseNode): boolean;
  ignoreMutation(m: { readonly target: Node; readonly type: string }): boolean;
  stopEvent(event: Event): boolean;
} {
  const doc = editor.options.element?.ownerDocument ?? globalThis.document;
  const dom = doc.createElement("div");
  dom.className = "satrain-code";
  const pre = dom.appendChild(doc.createElement("pre"));
  const code = pre.appendChild(doc.createElement("code"));
  codeColorsChunk.load().then(
    (m) => m.startColors(editor.view, dom, key),
    () => undefined, // offline: the code is there, without colors
  );
  return {
    dom,
    contentDOM: code,
    update: (next) => next.type === node.type,
    ignoreMutation: (m) => m.type !== "selection" && !code.contains(m.target),
    // Its tools are beside the code, in the same box.
    stopEvent: (e) => e.target !== dom && !pre.contains(e.target as Node), // as-ok: an event in the page is on a node
  };
}
