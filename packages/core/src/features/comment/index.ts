import {
  COMMENT_CLICK_META,
  COMMENT_MARK,
  COMMENT_REQUEST_META,
  THREAD_ID,
} from "../../comments/anchors.ts";
import { createCommentsApi } from "../../comments/api.ts";
import { createCommentLooks } from "../../comments/looks.ts";
import {
  KernelMarkBuilder,
  mergeAttributes,
  Plugin,
  PluginKey,
  runCommand,
  Selection,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";

/** Attributes of the `comment` mark. */
export interface CommentMarkAttrs {
  readonly threadId: string;
}

const clean = (value: unknown): string | null =>
  typeof value === "string" && THREAD_ID.test(value) ? value : null;

/**
 * Comment anchors: a mark that carries a thread id. Several threads may cover the same text (`excludes: ""`); the
 * thread's content lives in the host's `CommentStore`, never in the document. Exports drop it.
 */
export const comment: FeatureDefinition<"comment"> = /* @__PURE__ */ defineFeature({
  id: "comment",
  group: "collab",
  marks: [COMMENT_MARK],
  agent: {
    description: "Anchor of a comment thread (managed by the comments API, not authored directly).",
    attrs: { threadId: "id of the thread in the comment store" },
  },
  keymap: {
    requestComment: {
      keys: ["Mod-Alt-m"],
      description: "Comment on the selection",
      command: "requestComment",
    },
  },
  sanitize: {
    marks: {
      [COMMENT_MARK]: (a) => {
        const threadId = clean(a["threadId"]);
        return threadId ? { threadId } : null;
      },
    },
  },
  fidelity: [
    { format: "markdown", drops: ["comment"] },
    { format: "html", drops: ["comment"] },
    { format: "text", drops: ["comment"] },
  ],
  extensions: (ctx) => {
    const looks = createCommentLooks();
    ctx.services.provide("comments", (deps) => createCommentsApi(deps, looks));
    return [
      KernelMarkBuilder.create({
        name: COMMENT_MARK,
        inclusive: false,
        excludes: "",
        addAttributes() {
          return {
            threadId: {
              default: null,
              parseHTML: (el: HTMLElement) => clean(el.getAttribute("data-comment-thread")),
            },
          };
        },
        parseHTML: () => [
          {
            tag: "span[data-comment-thread]",
            getAttrs: (el) =>
              clean((el as HTMLElement).getAttribute("data-comment-thread")) ? {} : false,
          },
        ],
        renderHTML: ({ HTMLAttributes }) => {
          const id = clean(HTMLAttributes["threadId"]);
          return id
            ? ["span", mergeAttributes({ class: "satrain-comment", "data-comment-thread": id }), 0]
            : ["span", {}, 0];
        },
        renderMarkdown: (node, h) => h.renderChildren(node),
        addCommands() {
          return {
            requestComment:
              () =>
              ({ tr, dispatch }) => {
                if (dispatch) tr.setMeta(COMMENT_REQUEST_META, true);
                return true;
              },
          };
        },
        addKeyboardShortcuts() {
          return { "Mod-Alt-m": () => runCommand(this.editor, "requestComment") };
        },
        // Known when the view is made. A plugin that brings a view makes ProseMirror draw the whole page a second time.
        addMarkView:
          () =>
          ({ mark, view }) => {
            const dom = view.dom.ownerDocument.createElement("span");
            const id = clean(mark.attrs["threadId"]);
            if (!id) return { dom };
            dom.className = "satrain-comment";
            dom.setAttribute("data-comment-thread", id);
            return {
              dom,
              destroy: looks.add(id, dom),
              // How it looks is no change of the document.
              ignoreMutation: (m: { readonly type: string; readonly target: Node }) =>
                m.type === "attributes" && m.target === dom,
            };
          },
        addProseMirrorPlugins() {
          /** Where the button went down. */
          let down: { readonly x: number; readonly y: number } | null = null;
          return [
            new Plugin({
              key: new PluginKey("satrainCommentClick"),
              props: {
                // The click itself and not `handleClick`: another plugin may have answered that one, for example to
                // put the caret into a block that was selected. The caret still lands; the UI hears about the place.
                handleDOMEvents: {
                  mousedown(_view, { clientX: x, clientY: y }) {
                    down = { x, y };
                    return false;
                  },
                  click(view, event) {
                    const { target, clientX: left, clientY: top } = event;
                    const { selection } = view.state;
                    if (!(target instanceof Element && target.closest(".satrain-comment")))
                      return false;
                    // Words that were selected just now: the pointer went a way, or pressed twice. The selection
                    // cannot tell. It is still the one before the press, here and (in Safari) in the page as well.
                    const way = down ? Math.hypot(left - down.x, top - down.y) : 0;
                    if (event.button !== 0 || event.shiftKey || event.detail > 1 || way > 4)
                      return false;
                    const pos = view.posAtCoords({ left, top })?.pos ?? selection.from;
                    const tr = view.state.tr.setMeta(COMMENT_CLICK_META, pos);
                    if (!selection.empty) tr.setSelection(Selection.near(tr.doc.resolve(pos)));
                    view.dispatch(tr);
                    return false;
                  },
                },
              },
            }),
          ];
        },
      }),
    ];
  },
});
