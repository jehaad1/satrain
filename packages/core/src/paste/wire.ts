import type { GuardState } from "../editor/mode-guard.ts";
import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import type { Translator } from "../i18n/translator.ts";
import type { SatrainError } from "../internal/errors.ts";
import { holdOf, placeOf } from "../internal/hold.ts";
import type { JSONObject } from "../internal/json.ts";
import { whenIdle } from "../internal/when-idle.ts";
import type { ContentEngine } from "../io/content-engine.ts";
import {
  type EditorView,
  type Kernel,
  type KernelExtension,
  KernelExtensionBuilder,
  Plugin,
  PluginKey,
  type Selection,
  TextSelection,
} from "../kernel/index.ts";
import type { PolicyGuard } from "../policy/policy.ts";
import type { Env } from "../registry/types.ts";
import { copySlice, deleteCut, writeClipboard } from "./copy.ts";
import type { Drop } from "./drop-point.ts";
import type { PasteOutcome } from "./execute.ts";
import { loadPipeline, readyPipeline } from "./load.ts";
import type { PasteJob } from "./pipeline.ts";
import { plainFromHtml } from "./plain.ts";
import { kindsOf, readDataTransfer } from "./read.ts";
import type { ClipboardPayload, PasteSettings } from "./types.ts";

/** Inputs of {@link createPasteSystem}. */
export interface PasteWiring {
  readonly kernel: () => Kernel | null;
  readonly env: Env;
  readonly editorId: string;
  readonly guard: GuardState;
  readonly policy: PolicyGuard;
  readonly settings: PasteSettings;
  readonly features: ReadonlySet<string>;
  readonly t: Translator;
  readonly engine: ContentEngine;
  readonly emitter: Emitter<EventMap>;
  readonly onError: (error: SatrainError | Error) => void;
  /** A lone URL was pasted as a link: (url, from, to). */
  readonly onUrl?: (url: string, from: number, to: number) => void;
  /** Files that arrived by paste or drop (`drop` = by a drop, and where); the upload pipeline takes them. */
  readonly onFiles?: (files: readonly File[], drop?: Drop) => void;
}

/** Formats {@link ClipboardApi.serialize} can produce. */
export type CopyFormat = "markdown" | "html" | "json" | "text";

/** The editor's clipboard surface (`editor.clipboard`). */
export interface ClipboardApi {
  /** The selection (or the whole document when empty) in `format`; `null` when the editor is not ready. */
  serialize(format: CopyFormat): string | null;
  /** "Copy as Markdown/HTML/JSON/text" (EC-CPY-03): Clipboard API with an `execCommand` fallback. */
  copyAs(format: CopyFormat): Promise<boolean>;
  /**
   * Run the paste pipeline programmatically (agents, tests, "paste as" menus). The first paste of a page may have to
   * wait for a part of the editor: it is then `handledBy: "deferred"`, and `done` gives the result once it has landed.
   * @example
   * const first = editor.clipboard.paste({ html });
   * const outcome = (await first.done) ?? first;
   */
  paste(
    payload: ClipboardPayload,
    options?: { literal?: boolean; origin?: "paste" | "drop" },
  ): PasteOutcome;
}

/** The paste pipeline + copy/cut handlers as one engine extension, plus the public clipboard API. */
export function createPasteSystem(w: PasteWiring): {
  extension: KernelExtension;
  api: ClipboardApi;
} {
  const notice = (code: string, message: string, level: "info" | "warning"): void =>
    w.emitter.emit("notice", { code, message, level });

  /** Pastes that came before the pipeline's chunk, in order, each with the place it was made at. */
  const waiting: (() => void)[] = [];
  let landing = false;
  /** Run a paste now, or as soon as the pipeline's chunk is here (EC-PST-22). */
  const run = (job: PasteJob): PasteOutcome => {
    const ready = readyPipeline(w.features);
    if (ready && waiting.length === 0) return ready.pasteNow(w, job);
    const kernel = w.kernel();
    if (!kernel) return { handled: false, handledBy: "none", notes: [] };
    // What is typed meanwhile goes on after the paste: its place is kept, not the caret of the moment it lands.
    const at = placeOf(kernel.state.selection, () => (landing ? 1 : -1)); // after an earlier paste
    const stop = kernel.onTransaction(({ transaction, appended }) => {
      for (const tr of [transaction, ...appended]) at(tr);
    });
    let tell: (outcome: PasteOutcome) => void = () => undefined;
    const done = new Promise<PasteOutcome>((resolve) => {
      tell = resolve;
    });
    const { doc: made } = kernel.state;
    const land = (): void => {
      stop();
      const now = w.kernel();
      const pipeline = readyPipeline(w.features);
      const nothing: PasteOutcome = { handled: false, handledBy: "none", notes: [] };
      if (!now) {
        tell(nothing);
        return;
      }
      const { doc } = now.state;
      const own = at();
      // Another document may have been loaded meanwhile.
      const place = own.$from.doc === doc ? own : now.state.selection;
      // The point of a drop is a point of the document it was made on.
      const { drop, ...moved } = job;
      const paste = drop && doc.eq(made) ? job : moved;
      try {
        tell(pipeline ? pipeline.pasteAt(w, paste, place) : pasteAsText(now, paste, place));
      } catch (error) {
        w.onError(error instanceof Error ? error : new Error(String(error)));
        tell(nothing); // the ones behind it still land
      }
    };
    if (waiting.push(land) === 1) {
      const flush = (): void => {
        landing = true;
        for (const next of waiting.splice(0)) next();
        landing = false;
      };
      loadPipeline(w.features).then(flush, (error: unknown) => {
        w.onError(error instanceof Error ? error : new Error(String(error)));
        flush();
      });
    }
    return { handled: true, handledBy: "deferred", notes: [], done };
  };
  /** The chunk could not be fetched (offline): the words and the files still arrive, and the person is told. */
  const pasteAsText = (kernel: Kernel, job: PasteJob, place: Selection): PasteOutcome => {
    const { payload, files, origin } = job;
    const win = w.env.document?.defaultView;
    const text = payload.text || (payload.html && win ? plainFromHtml(payload.html, win) : "");
    const asFiles = files.length > 0 && !text && w.onFiles !== undefined;
    const kind = asFiles ? "files" : text ? "text" : "none";
    const outcome = (handledBy: string, notes: readonly string[] = []): PasteOutcome => ({
      handled: handledBy !== "none",
      handledBy,
      notes,
    });
    if (w.guard.mode !== "edit") return outcome("blocked");
    if (kind !== "none" && w.policy.check({ action: origin, detail: kind }) !== true) {
      notice("paste.denied", w.t.t("paste.denied"), "warning");
      return outcome("denied");
    }
    if (kind === "none") {
      notice("paste.failed", w.t.t("paste.failed"), "warning");
      return outcome("none");
    }
    const { view } = kernel.tiptap;
    view.dispatch(view.state.tr.setSelection(place));
    if (asFiles) w.onFiles?.(files);
    else {
      view.pasteText(text);
      notice("paste.plain", w.t.t("paste.plain"), "info");
    }
    w.emitter.emit("paste", { origin, kinds: kindsOf(payload), handledBy: kind, files });
    return outcome(kind, ["offline"]);
  };

  let literalNext = false;
  const key = new PluginKey("satrainClipboard");

  const handleCopy = (view: EditorView, e: ClipboardEvent, cut: boolean): boolean => {
    const slice = copySlice(view.state, w.settings.emptySelectionCopy ?? "none");
    const dt = e.clipboardData;
    if (!slice || !dt) return false;
    const decision = w.policy.check({ action: cut ? "cut" : "copy" });
    e.preventDefault();
    if (decision !== true) {
      notice("copy.denied", w.t.t("copy.denied"), "warning");
      return true;
    }
    writeClipboard(dt, slice, { source: w.editorId, cut });
    if (cut && w.guard.mode === "edit" && view.editable) deleteCut(view);
    return true;
  };

  const extension = KernelExtensionBuilder.create({
    name: "satrainClipboard",
    priority: 900,
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key,
          view: () => {
            // The pipeline is its own chunk: fetch it once the page is idle, so a paste rarely has to wait for it.
            return {
              destroy: whenIdle(w.env.document?.defaultView, () => {
                loadPipeline(w.features).catch(() => undefined); // retried by the first paste
              }),
            };
          },
          props: {
            handleKeyDown(_view, event) {
              if (
                (event.ctrlKey || event.metaKey) &&
                event.shiftKey &&
                event.key.toLowerCase() === "v"
              )
                literalNext = true;
              return false;
            },
            handleDrop(view, event, _slice, moved) {
              const dt = event.dataTransfer;
              if (moved || !dt) return false; // internal text drags keep ProseMirror's own move semantics
              const { payload, files } = readDataTransfer(dt);
              if (kindsOf(payload).length === 0) return false;
              const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (at) {
                const $pos = view.state.doc.resolve(at.pos);
                view.dispatch(view.state.tr.setSelection(TextSelection.near($pos)));
              }
              const outcome = run({
                payload,
                files,
                origin: "drop",
                ...(at ? { drop: { view, at, y: event.clientY } } : {}),
              });
              if (!outcome.handled) return false;
              event.preventDefault();
              view.focus(); // a drop leaves the focus where it was: Ctrl+Z would go nowhere
              return true;
            },
            handleDOMEvents: {
              copy: (view, e) => handleCopy(view, e as ClipboardEvent, false),
              cut: (view, e) => handleCopy(view, e as ClipboardEvent, true),
              /**
               * The event itself, not `handlePaste`: ProseMirror parses the whole clipboard before it asks that one,
               * a result nobody used (6 of the 16 seconds of a 1.2 MB page of tables).
               */
              paste(view, event) {
                if (!view.editable) return false;
                if (view.composing) return false; // EC-PST-16: composition owns the input
                const dt = event.clipboardData;
                if (!dt) return false;
                const { payload, files } = readDataTransfer(dt);
                const literal = literalNext;
                // A native Mod-Shift-V first fires an empty paste event: keep the flag until real content arrives.
                if (kindsOf(payload).length > 0) literalNext = false;
                if (kindsOf(payload).length === 0) return false;
                const job = { payload, files, origin: "paste", literal } as const;
                const hold = holdOf(view);
                if (hold?.busy()) {
                  // Behind a key that waits for its rules: it lands when, and where, that one has been pressed.
                  hold.after(view, Promise.resolve(), (_, _left, field) => {
                    if (field)
                      view.dom.ownerDocument.execCommand("insertText", false, payload.text ?? "");
                    else run(job);
                  });
                } else if (!run(job).handled) return false;
                event.preventDefault();
                return true;
              },
              keyup: () => {
                literalNext = false;
                return false;
              },
            },
          },
        }),
      ];
    },
  });

  const serialize = (format: CopyFormat): string | null => {
    const kernel = w.kernel();
    if (!kernel) return null;
    const slice = copySlice(kernel.state, "none");
    const content = slice
      ? ((slice.toJSON() as { content?: JSONObject[] } | null)?.content ?? [])
      : null;
    const doc: JSONObject = content
      ? w.engine.normalize({ type: "doc", content }).json
      : (kernel.state.doc.toJSON() as JSONObject); // as-ok: PM JSON is JSON-safe
    switch (format) {
      case "markdown":
        return w.engine.toMarkdown(doc).output;
      case "html":
        return w.engine.toHTML(doc);
      case "json":
        return JSON.stringify(w.engine.compact(doc));
      default:
        return w.engine.toText(doc);
    }
  };

  const writeText = async (text: string): Promise<boolean> => {
    const win = w.env.document?.defaultView;
    try {
      if (win?.navigator.clipboard) {
        await win.navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through to the legacy path */
    }
    const doc = w.env.document;
    if (!doc?.body) return false;
    // Browsers without a clipboard of their own (an old one, a page that is not https): rare, so in a chunk.
    return import("./copy-area.ts").then(
      (m) => m.copyFromArea(doc, text),
      () => false,
    );
  };

  const api: ClipboardApi = {
    serialize,
    async copyAs(format) {
      if (w.policy.check({ action: "copy", detail: format }) !== true) {
        notice("copy.denied", w.t.t("copy.denied"), "warning");
        return false;
      }
      const text = serialize(format);
      const ok = text !== null && (await writeText(text));
      notice(
        ok ? "copy.done" : "copy.failed",
        ok ? w.t.t("copy.done", { format }) : w.t.t("copy.failed"),
        ok ? "info" : "warning",
      );
      return ok;
    },
    paste(payload, options) {
      return run({
        payload,
        files: [],
        origin: options?.origin ?? "paste",
        literal: options?.literal === true,
        silent: true,
      });
    },
  };
  return { extension, api };
}
