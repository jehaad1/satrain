import type { Translator } from "../i18n/translator.ts";
import type { LocaleDefinition, MessageKey } from "../i18n/types.ts";
import { Decoration, DecorationSet, type EditorView, type ProseNode } from "../kernel/index.ts";
import { formatBytes } from "../uploads/format-bytes.ts";

const each = (root: ParentNode, selector: string, use: (el: HTMLElement) => void): void => {
  for (const el of root.querySelectorAll<HTMLElement>(selector)) use(el);
};

/** The words that stand around pictures, films and sounds. Their views are left alone: a film goes on playing. */
function rewriteMedia(root: HTMLElement, t: Translator): void {
  each(root, ".satrain-media__error", (box) => {
    const figure = box.closest<HTMLElement>(".satrain-figure");
    const upload = figure?.dataset["uploadState"];
    const kind = figure?.querySelector("img")
      ? ".image"
      : figure?.querySelector("video")
        ? ".video"
        : "";
    const message: MessageKey =
      upload === "failed"
        ? "upload.error"
        : upload === "interrupted"
          ? "upload.interrupted"
          : `media.loadFailed${kind}`;
    const retry: MessageKey =
      upload === "failed"
        ? "upload.retry"
        : upload === "interrupted"
          ? "upload.chooseFile"
          : "media.retry";
    const name = box.querySelector(".satrain-media__error-name")?.textContent;
    box.setAttribute("aria-label", name ? `${t.t(message)}: ${name}` : t.t(message));
    each(box, ".satrain-media__error-message", (el) => {
      el.textContent = t.t(message);
    });
    each(box, ".satrain-media__retry", (el) => {
      el.textContent = t.t(retry);
    });
  });
  each(root, ".satrain-player", (player) => {
    const playing = player.hasAttribute("data-playing");
    each(player, ".satrain-player__seek", (el) => el.setAttribute("aria-label", t.t("media.seek")));
    each(player, ".satrain-player__toggle", (el) =>
      el.setAttribute("aria-label", t.t(playing ? "media.pause" : "media.play")),
    );
  });
  each(root, ".satrain-file[data-size]", (file) =>
    each(file, ".satrain-file__size", (el) => {
      el.textContent = formatBytes(Number(file.dataset["size"]), t.locale);
    }),
  );
  each(root, ".satrain-media__progress", (el) =>
    el.setAttribute("aria-label", t.t("upload.uploading")),
  );
}

/** What a mark writes into its element (the tooltip of a due date), without the words inside it. */
function rewriteMarks(view: EditorView, node: ProseNode, pos: number): void {
  for (const mark of node.marks) {
    if (mark.type.name !== "due") continue;
    const spec = mark.type.spec.toDOM?.(mark, true);
    const title = Array.isArray(spec) && spec[1]?.title;
    const { node: at } = view.domAtPos(pos + 1);
    const el = (at instanceof HTMLElement ? at : at.parentElement)?.closest<HTMLElement>("[title]");
    if (el && typeof title === "string") el.title = title;
  }
}

/**
 * Another language in the page that is open (EC-LOC-05), in one go. The document, the caret and the undo history are not
 * touched and no block is built again: a table keeps its scroll. Blocks that draw themselves are asked to update, a date
 * is written anew, and the hints of empty lines are read again. Its own chunk: most pages keep their language.
 */
export function changeLocale(
  words: { readonly translator: Translator; setLocale(next: LocaleDefinition): void },
  view: EditorView | null,
  next: LocaleDefinition,
): void {
  const written: (() => void)[] = [];
  const drawn: Decoration[] = [];
  view?.state.doc.descendants((node, pos) => {
    const text = node.type.spec["satrainText"];
    if (node.type.name === "noteLink" && !node.attrs["title"]) {
      written.push(() => {
        const dom = view.nodeDOM(pos);
        if (dom) dom.textContent = words.translator.t("noteLink.untitled");
      });
    } else if (typeof text === "function") {
      const dom = view.nodeDOM(pos);
      if (dom && dom.textContent === text(node))
        written.push(() => {
          dom.textContent = text(node);
        });
    } else if (node.marks.length > 0) {
      written.push(() => rewriteMarks(view, node, pos));
    } else if (view.someProp("nodeViews", (views) => views[node.type.name])) {
      // Only its spec differs from no decoration, which is what makes the view of the block update.
      drawn.push(Decoration.node(pos, pos + node.nodeSize, {}, { words: next.id }));
    }
  });
  words.setLocale(next);
  if (!view) return;
  for (const write of written) write();
  rewriteMedia(view.dom, words.translator);
  const marks = DecorationSet.create(view.state.doc, drawn);
  view.setProps({ decorations: () => marks });
  view.setProps({ decorations: () => null });
}
