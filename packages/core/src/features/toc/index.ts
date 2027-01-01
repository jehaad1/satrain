import { BLOCK_WORDS } from "../../i18n/blocks.ts";

export { isTocMarker } from "./marker.ts";

import {
  KernelExtensionBuilder,
  KernelNodeBuilder,
  Plugin,
  PluginKey,
  Selection,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { fillToc, fillTocs, headingsTouched, tocEntries } from "./headings.ts";

/** The link of a table of contents that was pressed. */
const linkAt = (event: Event): HTMLElement | null =>
  event.target instanceof Element
    ? event.target.closest<HTMLElement>("nav.satrain-toc a[data-heading-id]")
    : null;

/** Table-of-contents attributes. */
export interface TocAttrs {
  readonly id: string | null;
  readonly minLevel: 1 | 2 | 3 | 4 | 5 | 6 | null;
  readonly maxLevel: 1 | 2 | 3 | 4 | 5 | 6 | null;
  readonly title: string | null;
}

const level = (v: unknown): number | null => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 6 ? n : null;
};

/** Table of contents: lists the document's headings (generated, never stored). */
export const toc: FeatureDefinition<"toc"> = /* @__PURE__ */ defineFeature({
  id: "toc",
  words: BLOCK_WORDS,
  group: "structure",
  requires: ["heading"],
  nodes: ["toc"],
  blockAttrs: { types: ["toc"], keys: ["id"] },
  agent: {
    markdown: "[TOC]",
    description: "A generated table of contents of the document's headings.",
    attrs: { minLevel: "1–6 or null", maxLevel: "1–6 or null", title: "optional heading text" },
  },
  sanitize: {
    nodes: {
      toc: (a) => {
        const min = level(a["minLevel"]);
        const max = level(a["maxLevel"]);
        return {
          ...a,
          minLevel: min,
          maxLevel: min !== null && max !== null && max < min ? min : max,
          title: typeof a["title"] === "string" ? a["title"].slice(0, 200) : null,
        };
      },
    },
  },
  extensions: (ctx) => [
    KernelNodeBuilder.create({
      name: "toc",
      addNodeView() {
        return ((props: {
          node: { attrs: Record<string, unknown> };
          editor: { state: { doc: never }; options: { element?: HTMLElement | null } };
        }) => {
          const nav = (
            props.editor.options.element?.ownerDocument ?? globalThis.document
          ).createElement("nav");
          nav.className = "satrain-toc";
          nav.contentEditable = "false";
          const paint = (attrs: Record<string, unknown>): void => {
            nav.dataset["minLevel"] = String(attrs["minLevel"] ?? "");
            nav.dataset["maxLevel"] = String(attrs["maxLevel"] ?? "");
            nav.setAttribute("aria-label", String(attrs["title"] || ctx.t.t("block.toc")));
            fillToc(nav, tocEntries(props.editor.state.doc, attrs), ctx.t.t("toc.empty"));
          };
          paint(props.node.attrs);
          return {
            dom: nav,
            update: (node: { type: unknown; attrs: Record<string, unknown> }) => {
              if (node.type !== (props.node as unknown as { type: unknown }).type) return false;
              paint(node.attrs);
              return true;
            },
            ignoreMutation: () => true,
          };
        }) as never;
      },
      group: "block",
      atom: true,
      selectable: true,
      addAttributes() {
        const data = (name: string, attr: string) => ({
          default: null,
          parseHTML: (el: HTMLElement) => el.getAttribute(attr),
          renderHTML: (a: Record<string, unknown>) =>
            a[name] !== null && a[name] !== undefined ? { [attr]: String(a[name]) } : {},
        });
        return {
          minLevel: data("minLevel", "data-min-level"),
          maxLevel: data("maxLevel", "data-max-level"),
          title: data("title", "data-title"),
        };
      },
      parseHTML: () => [{ tag: "nav.satrain-toc" }],
      renderHTML: ({ node, HTMLAttributes }) => [
        "nav",
        {
          ...HTMLAttributes,
          class: "satrain-toc",
          "aria-label": String(node.attrs["title"] || ctx.t.t("block.toc")),
        },
      ],
      renderMarkdown: () => "[TOC]",
    }),
    // The list is generated: repaint every toc when the document changes; links move the selection to the heading.
    KernelExtensionBuilder.create({
      name: "satrainTocRefresh",
      extendNodeSchema: (node) => (node.name === "toc" ? { satrainHtml: fillTocs } : {}),
      addProseMirrorPlugins() {
        let finger = false;
        return [
          new Plugin({
            key: new PluginKey("satrainTocRefresh"),
            view: () => ({
              update(view, prev) {
                if (view.state.doc === prev.doc || !headingsTouched(prev.doc, view.state.doc))
                  return;
                for (const nav of view.dom.querySelectorAll<HTMLElement>("nav.satrain-toc")) {
                  const { minLevel, maxLevel } = nav.dataset;
                  fillToc(
                    nav,
                    tocEntries(view.state.doc, { minLevel, maxLevel }),
                    ctx.t.t("toc.empty"),
                  );
                }
              },
            }),
            props: {
              handleDOMEvents: {
                pointerdown(_view, event) {
                  finger = event.pointerType === "touch"; // Safari's click does not say it
                  return false;
                },
                // The press alone gives the page's focus to the text: the click decides.
                mousedown(_view, event) {
                  if (linkAt(event)) event.preventDefault();
                  return false;
                },
                click(view, event) {
                  const id = linkAt(event)?.dataset["headingId"];
                  if (!id) return false;
                  event.preventDefault();
                  let target = -1;
                  view.state.doc.descendants((node, pos) => {
                    if (target >= 0) return false;
                    if (node.attrs["id"] === id) target = pos;
                    return target < 0 && !node.isTextblock;
                  });
                  if (target < 0) return true;
                  view.dispatch(
                    view.state.tr.setSelection(Selection.near(view.state.doc.resolve(target + 1))),
                  );
                  // A finger in a page that is only read goes on reading: no keyboard for it.
                  if (!finger || view.hasFocus()) view.focus();
                  // To the top, as a link in a page does; `scroll-padding` keeps it clear of what sticks there.
                  const heading = view.nodeDOM(target);
                  if (heading instanceof HTMLElement) heading.scrollIntoView?.({ block: "start" });
                  return true;
                },
              },
            },
          }),
        ];
      },
    }),
  ],
});
