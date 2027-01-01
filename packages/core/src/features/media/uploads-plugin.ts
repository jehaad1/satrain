import type { Translator } from "../../i18n/translator.ts";
import { inFirefox } from "../../internal/firefox.ts";
import {
  Decoration,
  DecorationSet,
  type EditorView,
  KernelExtensionBuilder,
  NodeSelection,
  Plugin,
  PluginKey,
  type ProseNode as ProseNodeT,
  ReplaceAroundStep,
  ReplaceStep,
  type Selection,
  TextSelection,
  type Transaction,
} from "../../kernel/index.ts";
import type { UploadBridge } from "./bridge.ts";
import { follow } from "./loader.ts";

/** Meta that makes the plugin rebuild its decorations (sent when an upload changes state). */
export const UPLOADS_REFRESH = "satrainUploadsRefresh";
// module-state-ok: immutable lookup
const MEDIA: ReadonlySet<string> = new Set(["image", "video", "audio", "embed"]);
const key = new PluginKey<DecorationSet>("satrainUploads");

const uploadIdOf = (node: ProseNodeT): string | null => {
  const id = node.attrs["uploadId"];
  return typeof id === "string" ? id : null;
};

/** Find the node bound to `id`: its position, or `null` (the one O(n) scan, run only on rare events). */
export function findUploadNode(
  doc: ProseNodeT,
  id: string,
): { readonly pos: number; readonly node: ProseNodeT } | null {
  let found: { pos: number; node: ProseNodeT } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (uploadIdOf(node) === id) found = { pos, node };
    return found === null && !node.isTextblock;
  });
  return found;
}

/** Upload ids carried by nodes inside a fragment (a replaced range or an inserted slice). */
function idsIn(fragment: {
  descendants(f: (node: ProseNodeT) => boolean | undefined): void;
}): string[] {
  const out: string[] = [];
  fragment.descendants((node) => {
    const id = uploadIdOf(node);
    if (id) out.push(id);
    return !node.isTextblock;
  });
  return out;
}

/** Ids of placeholders inserted / removed by a transaction (steps are inspected, never the whole document). */
function touched(tr: Transaction): { inserted: string[]; removed: string[] } {
  const inserted: string[] = [];
  const removed: string[] = [];
  tr.steps.forEach((step, i) => {
    if (!(step instanceof ReplaceStep) && !(step instanceof ReplaceAroundStep)) return;
    inserted.push(...idsIn(step.slice.content));
    const before = tr.docs[i];
    if (before) removed.push(...idsIn(before.slice(step.from, step.to).content));
  });
  return { inserted, removed };
}

function decorate(doc: ProseNodeT, bridge: UploadBridge, t: Translator): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    const id = uploadIdOf(node);
    if (id) {
      const record = bridge.manager?.get(id);
      const state =
        record?.status === "failed" || record?.status === "aborted"
          ? "failed"
          : record || bridge.resuming
            ? "uploading"
            : "interrupted"; // EC-MED-15: a placeholder nobody is uploading for
      const part = record && record.total > 0 ? Math.min(1, record.loaded / record.total) : 0;
      const label =
        (record?.waiting && bridge.waiting?.()) ||
        t.t(
          state === "failed"
            ? "upload.error"
            : state === "interrupted"
              ? "upload.interrupted"
              : "upload.uploading",
        );
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          "data-upload-state": state,
          // The label is our own i18n string; JSON quoting makes it a valid CSS string for `content: var(...)`.
          style: `--satrain-upload-label:${JSON.stringify(label)};--satrain-media-part:${part}`,
        }),
      );
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, decorations);
}

/** What a press on an empty caption, or beside the controls of a sound, selects. */
function pressed(view: EditorView, target: EventTarget | null): Selection | null {
  if (!(target instanceof Element)) return null;
  const { doc } = view.state;
  const caption = target.closest(".satrain-media__caption");
  if (caption)
    return caption.textContent === "" ? TextSelection.create(doc, view.posAtDOM(caption, 0)) : null;
  if (!target.closest(".satrain-player") || target.closest("button, input")) return null;
  const words = target.closest("figure")?.querySelector(".satrain-media__caption");
  return words ? NodeSelection.create(doc, doc.resolve(view.posAtDOM(words, 0)).before()) : null;
}

/** The media block at this place is selected, and its keys go to the editor. */
function choose(view: EditorView, pos: number): void {
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
  // A pressed video takes the focus from the page, and with it the tools and the keys (EC-MED-47). By finger it keeps
  // it: the keyboard would come up over what is being watched.
  const win = view.dom.ownerDocument.defaultView;
  if (!view.hasFocus() && !win?.matchMedia?.("(pointer: coarse)").matches) view.focus();
}

/**
 * Binds media placeholders to the upload manager:
 *  - decorations expose the state (`uploading` / `failed` / `interrupted`) to CSS and the UI;
 *  - a placeholder that comes back through undo/redo/paste after its upload finished gets its final `src` (EC-MED-12);
 *  - a deleted placeholder aborts its upload, and one that comes back is sent again (EC-MED-11).
 * Cost is proportional to what a transaction changed: steps are inspected, never the document.
 */
export function uploadsExtension(
  bridge: UploadBridge,
  t: Translator,
): ReturnType<typeof KernelExtensionBuilder.create> {
  return KernelExtensionBuilder.create({
    name: "satrainUploads",
    priority: 800,
    addProseMirrorPlugins: () => [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_config, state) => decorate(state.doc, bridge, t),
          apply(tr, set) {
            if (tr.getMeta(UPLOADS_REFRESH)) return decorate(tr.doc, bridge, t);
            if (!tr.docChanged) return set;
            return touched(tr).inserted.length > 0
              ? decorate(tr.doc, bridge, t)
              : set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            const set = key.getState(state) ?? DecorationSet.empty;
            const { $from } = state.selection;
            if (!MEDIA.has($from.parent.type.name)) return set;
            // The caret is in the caption: an empty one stays in sight (EC-MED-22).
            const pos = $from.before();
            return set.add(state.doc, [
              Decoration.node(pos, pos + $from.parent.nodeSize, { "data-caption-open": "" }),
            ]);
          },
          handleDOMEvents: {
            // Where the browser finds no text it puts the caret into the nearest line, another one: an empty caption is
            // written in by a press on it (EC-MED-22), and the row of a sound is selected (EC-MED-47).
            mousedown(view, event) {
              const selection = view.editable && event.button === 0 && pressed(view, event.target);
              if (!selection) return false;
              event.preventDefault();
              view.dispatch(view.state.tr.setSelection(selection));
              view.focus();
              return true;
            },
            // The controls of a video in Firefox keep every press to themselves, also one on the picture: the page hears
            // of the focus only (EC-MED-47).
            focusin(view, event) {
              const { target } = event;
              if (!view.editable || !(target instanceof HTMLVideoElement)) return false;
              // By the Tab key it shows where it is.
              if (!inFirefox(target) || target.matches(":focus-visible")) return false;
              const words = target.closest("figure")?.querySelector("figcaption");
              if (words) choose(view, view.state.doc.resolve(view.posAtDOM(words, 0)).before());
              return false;
            },
            // While writing, a press on a file selects it, as on a picture; with Mod it opens beside the page
            // (EC-MED-25).
            click(view, event) {
              const link =
                event.target instanceof Element &&
                event.target.closest<HTMLAnchorElement>("a.satrain-file__link");
              if (!link) return false;
              if (view.editable && !event.metaKey && !event.ctrlKey) event.preventDefault();
              else follow(bridge.loader, event, link, "file");
              return false;
            },
          },
          // The frame is `contenteditable=false`: ProseMirror leaves a click there with the old selection, so a
          // click on the media itself selects the block (the caption stays the editable part).
          handleClickOn(view, _pos, node, nodePos, event) {
            const target = event.target;
            if (!MEDIA.has(node.type.name) || !(target instanceof Element)) return false;
            if (!target.closest(".satrain-media__frame")) return false;
            choose(view, nodePos);
            return true;
          },
        },
        appendTransaction(transactions, _old, state) {
          const changed = transactions.filter((t) => t.docChanged);
          if (changed.length === 0) return null;
          const inserted = new Set<string>();
          const removed = new Set<string>();
          for (const t of changed) {
            const seen = touched(t);
            for (const id of seen.inserted) inserted.add(id);
            for (const id of seen.removed) removed.add(id);
          }
          const tr = bridge.restore?.(state, inserted);
          const gone = [...removed].filter(
            (id) => !inserted.has(id) && !findUploadNode(state.doc, id),
          );
          if (gone.length > 0) bridge.onDeleted?.(gone);
          if (inserted.size > 0) bridge.onBack?.([...inserted]);
          return tr ?? null;
        },
      }),
    ],
  });
}
