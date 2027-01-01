import { BLOCK_WORDS } from "../../i18n/blocks.ts";
import type { Translator } from "../../i18n/translator.ts";
import { holdOf } from "../../internal/hold.ts";
import { later } from "../../internal/later.ts";
import { formula, formulaInLine } from "../../internal/markdown-text.ts";
import {
  Decoration,
  DecorationSet,
  KernelNodeBuilder,
  NodeSelection,
  Plugin,
  type ProseNode,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { texChunk } from "./chunk.ts";
import { rowsOf } from "./rows.ts";
import { inlineMathRule, mathBlockRule } from "./rules.ts";
import { MAX_LATEX, type MathViewProps } from "./view-props.ts";

export { texChunk } from "./chunk.ts";
export { MAX_LATEX } from "./view-props.ts";

/** Block equation attributes. */
export interface MathBlockAttrs {
  readonly id: string | null;
  readonly latex: string;
}
/** Inline equation attributes. */
export interface MathInlineAttrs {
  readonly latex: string;
}

/** Math options. */
export interface MathOptions {
  /**
   * Render TeX into `target` with a renderer of your own (e.g. KaTeX). Return `false` to show the source. Without one
   * the editor draws equations itself, as MathML; TeX it does not know shows as its source. A renderer that loads later
   * fires `satrain:math-ready` on the document when it is there.
   */
  readonly render: ((latex: string, display: boolean, target: HTMLElement) => boolean) | null;
}

const clean = (a: Readonly<Record<string, unknown>>): Record<string, unknown> => ({
  ...a,
  latex: typeof a["latex"] === "string" ? a["latex"].slice(0, MAX_LATEX) : "",
});

/** Fired on the document when a lazily loaded renderer (KaTeX) becomes ready, so every equation paints itself again. */
export const MATH_READY_EVENT = "satrain:math-ready";

/**
 * An equation: the rendered formula (the editor's own drawing, the host's renderer, or the TeX source when neither knows
 * it), and, while it is being edited, a TeX field under it with a live preview (`edit.ts`). A click (or Enter on a
 * selected equation) opens the field; a new, empty equation opens it at once.
 */
function mathView(own: MathOptions["render"], display: boolean, words: Translator) {
  return (props: MathViewProps) => {
    const doc = props.editor.options.element?.ownerDocument ?? globalThis.document;
    const tag = display ? "div" : "span";
    const dom = doc.createElement(tag);
    dom.className = "satrain-math";
    dom.contentEditable = "false";
    const out = dom.appendChild(doc.createElement(tag));
    out.className = "satrain-math__out";
    let attrs = props.node.attrs;
    let editing: { readonly value: () => string; close(): void } | null = null;
    let waiting = !own && !texChunk.peek();
    let offKey: (() => void) | null = null;
    const latexOfNode = (): string => String(attrs["latex"] ?? "");

    const draw = (latex: string, target: HTMLElement): boolean => {
      const render = own ?? texChunk.peek()?.renderTex;
      try {
        return latex !== "" && (render?.(latex, display, target) ?? false);
      } catch {
        return false;
      }
    };
    const paint = (): void => {
      dom.dataset["latex"] = latexOfNode();
      const latex = editing ? editing.value() : latexOfNode();
      const next = doc.createElement(tag);
      const ok = draw(latex, next);
      // Half a formula is no formula: while it is typed the last one that made sense stays, a little fainter.
      const keep = !ok && editing !== null && latex !== "" && dom.hasAttribute("data-drawn");
      dom.toggleAttribute("data-stale", keep);
      // The source is not shown while the renderer is on its way: it would jump into a formula a moment later.
      dom.toggleAttribute("data-waiting", waiting && latex !== "");
      if (waiting)
        out.dataset["rows"] = rowsOf(latex); // the room it will take
      else out.removeAttribute("data-rows");
      if (keep) return;
      dom.toggleAttribute("data-drawn", ok);
      if (!ok) {
        const code = doc.createElement("code");
        if (latex === "") code.className = "satrain-math__empty";
        code.textContent = latex || words.t("math.empty");
        next.replaceChildren(code);
      }
      out.replaceChildren(...next.childNodes);
    };

    const edit = (late: typeof import("./late.ts"), left = false): void => {
      // Nobody opens a field for somebody who has gone elsewhere without writing in it.
      if (left || editing || !dom.isConnected || !props.editor.isEditable) return;
      editing = late.editEquation({
        dom,
        display,
        latex: latexOfNode(),
        words,
        props,
        onInput: paint,
        onClose() {
          editing = null;
        },
      });
      paint();
    };
    // Typed before the field is here: it is for the field (EC-BHV-34).
    const open = (): void => {
      const { view } = props.editor;
      const hold = holdOf(view);
      if (hold && !texChunk.peek()) hold.after(view, texChunk.load(), edit);
      else later(texChunk.load(), (late) => edit(late)); // offline: the next press asks again
    };

    dom.addEventListener("mousedown", (e) => {
      if (
        !props.editor.isEditable ||
        (e.target instanceof Node && !out.contains(e.target) && editing)
      )
        return;
      e.preventDefault();
      open();
    });
    doc.addEventListener(MATH_READY_EVENT, paint);
    if (waiting) {
      const done = (): void => {
        waiting = false;
        paint();
      };
      texChunk.load().then(done, done); // offline: the source
    }
    paint();
    // A brand new, empty equation opens for typing straight away.
    if (latexOfNode() === "" && props.editor.isEditable) queueMicrotask(open);

    return {
      dom,
      update(node: ProseNode) {
        if (node.type !== props.node.type) return false;
        const same = attrs === node.attrs; // only what is selected changed
        attrs = node.attrs;
        if (!editing && (!same || latexOfNode() === "")) paint();
        return true;
      },
      // Selected with the keyboard, Enter opens the formula for editing (as a click does).
      selectNode() {
        dom.classList.add("ProseMirror-selectednode");
        const root = props.editor.view.dom;
        offKey?.();
        const onKey = (e: KeyboardEvent): void => {
          if (
            e.key !== "Enter" ||
            e.isComposing ||
            e.shiftKey ||
            e.metaKey ||
            e.ctrlKey ||
            e.altKey
          )
            return;
          e.preventDefault();
          e.stopPropagation();
          open();
        };
        root.addEventListener("keydown", onKey, true);
        offKey = () => root.removeEventListener("keydown", onKey, true);
      },
      deselectNode() {
        dom.classList.remove("ProseMirror-selectednode");
        offKey?.();
        offKey = null;
      },
      // Keys and presses inside the panel belong to it, not to the document.
      stopEvent: (e: Event) =>
        e.target instanceof Node && e.target !== dom && !out.contains(e.target),
      ignoreMutation: () => true,
      destroy() {
        doc.removeEventListener(MATH_READY_EVENT, paint);
        offKey?.();
        editing?.close();
      },
    };
  };
}

/** Pull TeX out of a KaTeX/MathJax rendering pasted from the web. */
function latexOf(el: HTMLElement): string | false {
  const own = el.getAttribute("data-latex");
  if (own !== null) return own;
  const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
  return annotation?.textContent ?? false;
}

/**
 * An equation among selected words. The browser would mark every symbol for itself, with stripes where two boxes meet
 * and holes between them; the equation is marked as a whole instead (EC-SEL-42).
 */
const selectedEquations = (): Plugin =>
  new Plugin({
    props: {
      decorations({ doc, selection }) {
        const { empty, from, to } = selection;
        if (empty || selection instanceof NodeSelection) return null;
        const found: Decoration[] = [];
        doc.nodesBetween(from, to, (node, pos) => {
          if (node.type.name.startsWith("math"))
            found.push(Decoration.node(pos, pos + node.nodeSize, { "data-marked": "" }));
        });
        return found.length > 0 ? DecorationSet.create(doc, found) : null;
      },
    },
  });

/** Equations: block (`$$…$$`) and inline (`$…$`). Drawn as MathML by a chunk of its own, or by the host's renderer. */
export const math: FeatureDefinition<"math", MathOptions> = /* @__PURE__ */ defineFeature({
  id: "math",
  words: BLOCK_WORDS,
  group: "inline",
  nodes: ["mathBlock", "mathInline"],
  options: { render: null },
  blockAttrs: { types: ["mathBlock"], keys: ["id"] },
  agent: {
    description: "TeX equations (block and inline). Attribute `latex` holds the formula.",
    attrs: { latex: "TeX source without delimiters" },
    markdown: "Inline $x^2$, or on its own:\n\n$$\nx^2\n$$",
  },
  sanitize: { nodes: { mathBlock: clean, mathInline: clean } },
  extensions: (ctx) => [
    KernelNodeBuilder.create({
      name: "mathBlock",
      addProseMirrorPlugins: () => [selectedEquations()],
      group: "block",
      atom: true,
      selectable: true,
      addAttributes() {
        return {
          latex: {
            default: "",
            parseHTML: (el: HTMLElement) => latexOf(el) || "",
            renderHTML: () => ({}),
          },
        };
      },
      addNodeView() {
        return mathView(ctx.options.render, true, ctx.t) as never;
      },
      addInputRules() {
        return [mathBlockRule(this.type)];
      },
      parseHTML: () => [
        { tag: "div.satrain-math" },
        {
          tag: "span.katex-display",
          getAttrs: (el) => (latexOf(el as HTMLElement) === false ? false : null),
        },
      ],
      renderHTML: ({ node, HTMLAttributes }) => [
        "div",
        {
          ...HTMLAttributes,
          class: "satrain-math",
          "data-latex": String(node.attrs["latex"] ?? ""),
        },
        ["code", {}, String(node.attrs["latex"] ?? "")],
      ],
      markdownTokenName: "mathBlock",
      markdownTokenizer: {
        name: "mathBlock",
        level: "block",
        start: (src: string) => src.search(/^\$\$/m),
        tokenize: (src: string) => {
          const match =
            /^\$\$[ \t]*\n([\s\S]*?)\n\$\$[ \t]*(?:\n|$)/.exec(src) ??
            // Two of them on a line are words with formulas between, and not one formula.
            /^\$\$((?:(?!\$\$)[^\n])+)\$\$[ \t]*(?:\n|$)/.exec(src);
          return match
            ? { type: "mathBlock", raw: match[0], text: (match[1] ?? "").trim() }
            : undefined;
        },
      },
      parseMarkdown: (token, helpers) =>
        helpers.createNode("mathBlock", { latex: token.text ?? "" }),
      renderMarkdown: (node) => {
        // Two signs together would end the block; apart they mean the same to a formula.
        const latex = formula(String(node.attrs?.["latex"] ?? "")).replace(/\$(?=\$)/g, "$ ");
        return `$$\n${latex}\n$$`;
      },
    }),
    KernelNodeBuilder.create({
      name: "mathInline",
      group: "inline",
      inline: true,
      atom: true,
      selectable: true,
      addAttributes() {
        return {
          latex: {
            default: "",
            parseHTML: (el: HTMLElement) => latexOf(el) || "",
            renderHTML: () => ({}),
          },
        };
      },
      addNodeView() {
        return mathView(ctx.options.render, false, ctx.t) as never;
      },
      addInputRules() {
        return [inlineMathRule(this.type)];
      },
      parseHTML: () => [
        { tag: "span.satrain-math" },
        {
          tag: "span.katex",
          getAttrs: (el) => (latexOf(el as HTMLElement) === false ? false : null),
        },
      ],
      renderHTML: ({ node, HTMLAttributes }) => [
        "span",
        {
          ...HTMLAttributes,
          class: "satrain-math",
          "data-latex": String(node.attrs["latex"] ?? ""),
        },
        ["code", {}, String(node.attrs["latex"] ?? "")],
      ],
      renderText: ({ node }) => String(node.attrs["latex"] ?? ""),
      markdownTokenName: "mathInline",
      markdownTokenizer: {
        name: "mathInline",
        level: "inline",
        start: (src: string) => src.indexOf("$"),
        tokenize: (src: string) => {
          const match =
            /^\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/.exec(src) ??
            // Two signs on each side, between words: a formula too, as on GitHub.
            /^\$\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$\$(?!\$)/.exec(src);
          return match ? { type: "mathInline", raw: match[0], text: match[1] ?? "" } : undefined;
        },
      },
      parseMarkdown: (token, helpers) =>
        helpers.createNode("mathInline", { latex: token.text ?? "" }),
      renderMarkdown: (node) => `$${formulaInLine(String(node.attrs?.["latex"] ?? ""))}$`,
    }),
  ],
});
