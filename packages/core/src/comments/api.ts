import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import type { Translator } from "../i18n/translator.ts";
import { blockIdKey } from "../ids/block-id-plugin.ts";
import { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { type LazyChunk, lazyChunk } from "../internal/lazy-chunk.ts";
import { err, type Result } from "../internal/result.ts";
import type { Kernel } from "../kernel/index.ts";
import { createStore, type Store } from "../sync/types.ts";
import {
  COMMENT_CLICK_META,
  COMMENT_MARK,
  COMMENT_REQUEST_META,
  scanThreads,
  threadsAt,
} from "./anchors.ts";
import type { CommentLooks } from "./looks.ts";
import {
  eventOf,
  type FoundTarget,
  targetOfBlock,
  targetOfSelection,
  withWords,
} from "./targets.ts";
import type { CommentStore, Thread, ThreadAnchor, ThreadId, ThreadRange } from "./types.ts";

/** Where a new thread attaches. */
export type CommentTarget =
  | "selection"
  | "page"
  | { readonly range: ThreadRange }
  | { readonly ranges: readonly ThreadRange[] }
  | { readonly blockId: string };

/** `editor.comments`: the document side of comments: anchors, orphans, creation, removal. */
export interface CommentsApi {
  /** The `comment` feature is on (otherwise everything here is inert). */
  readonly enabled: boolean;
  /** The host's store, if one was given (`options.comments`). */
  readonly store: CommentStore | null;
  /** All threads (empty without a store). */
  readonly threads: Store<readonly Thread[]>;
  /** Can the user comment right now (feature + store permission + a mode that allows it)? */
  canComment(): boolean;
  /** Ranges each thread covers, memoized per document value. */
  anchored(): ReadonlyMap<ThreadId, readonly ThreadRange[]>;
  /** Thread ids at a position (default: the caret), innermost first. */
  threadsAt(pos?: number): readonly ThreadId[];
  /** First range of a thread, or `null` (orphaned / page / block anchor). */
  rangeOf(threadId: ThreadId): ThreadRange | null;
  /** Threads whose anchor no longer exists in the document (text deleted, block removed). */
  orphans(): readonly Thread[];
  /** Create a thread and anchor it: store first, then the mark. */
  create(body: JSONObject, target?: CommentTarget): Promise<Result<Thread>>;
  /** Add the mark for an existing thread (re-attach an orphan to new text). */
  attach(threadId: ThreadId, range: ThreadRange): boolean;
  /** Remove a thread's mark everywhere (the thread itself stays in the store: it becomes an orphan). */
  detach(threadId: ThreadId): boolean;
  /** Delete the thread from the store and remove its mark. */
  remove(threadId: ThreadId): Promise<Result<true>>;
  /**
   * Ask the UI to comment on the selection (`commentRequest` event): on its words, on the words of the selected cells,
   * or on the selected block. With only a caret it is about the block of the caret, and in commented words it asks to
   * open their thread (`commentClick`). `blockId` asks for a comment on that block: on its words if it is a line of
   * text, on the whole block otherwise.
   */
  request(target?: { readonly blockId: string }): void;
  /**
   * Ask the UI to show threads (`commentClick` event): beside their words or block, or in the list of the page. Use it
   * for a link to a comment. `focus` puts the cursor into the answer.
   */
  open(threadIds: ThreadId | readonly ThreadId[], options?: { readonly focus?: boolean }): boolean;
  /** The threads that {@link CommentsApi.highlight} lights up now. */
  readonly highlighted: Store<readonly ThreadId[]>;
  /** Light up the words of the threads that are open in the UI; an empty list ends it. */
  highlight(threadIds: readonly ThreadId[]): void;
}

/** Everything {@link createCommentsApi} needs. */
export interface CommentsDeps {
  readonly kernel: () => Kernel | null;
  readonly features: ReadonlySet<string>;
  readonly store: CommentStore | undefined;
  readonly emitter: Emitter<EventMap>;
  readonly mode: () => string;
  readonly t: Translator;
  readonly sourceMeta: string;
}

/**
 * What saves and deletes comments: fetched when somebody is about to write one (tests load it up front).
 *
 * @example
 * await commentSaving.load();
 * @since 0.1.0
 */
export const commentSaving: LazyChunk<typeof import("./save.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./save.ts"),
);
type Saving = typeof import("./save.ts");
/** At once when the code is here. Without a line there is no store either: the composer keeps what was written. */
function saving<T>(run: (m: Saving) => Promise<Result<T>>): Promise<Result<T>> {
  const here = commentSaving.peek();
  if (here) return run(here);
  return commentSaving
    .load()
    .then(run, (cause: unknown) =>
      err(new SatrainError("E_STORE", "Comments cannot be saved now.", undefined, { cause })),
    );
}

const EMPTY: Store<readonly Thread[]> = createStore<readonly Thread[]>([]);

/** Build `editor.comments`. Marks are written as history-free API transactions that the `commentOnly` guard lets through. */
export function createCommentsApi(
  deps: CommentsDeps,
  looks: CommentLooks,
): { api: CommentsApi; dispose(): void } {
  const enabled = deps.features.has(COMMENT_MARK);
  const store = deps.store ?? null;
  const live = (): Kernel | null => {
    const kernel = deps.kernel();
    return kernel?.isDestroyed === false ? kernel : null;
  };
  const modeAllows = (): boolean => deps.mode() === "edit" || deps.mode() === "commentOnly";
  const canComment = (): boolean =>
    enabled && store !== null && live() !== null && modeAllows() && store.can("create");

  /** Put the mark of a thread on these words, or take it away. */
  const mark = (threadId: ThreadId, ranges: readonly ThreadRange[], put: boolean): boolean => {
    const kernel = live();
    const type = kernel?.state.schema.marks[COMMENT_MARK];
    if (!kernel || !type || !modeAllows()) return false;
    const { tr, doc } = kernel.state;
    const own = type.create({ threadId });
    tr.setMeta("addToHistory", false).setMeta(deps.sourceMeta, "api");
    for (const range of ranges) {
      const from = Math.max(0, range.from);
      const to = Math.min(doc.content.size, range.to);
      if (from < to) tr[put ? "addMark" : "removeMark"](from, to, own);
    }
    return tr.docChanged && kernel.dispatch(tr) !== false;
  };

  const anchored = (): ReadonlyMap<ThreadId, readonly ThreadRange[]> => {
    const kernel = live();
    return kernel && enabled ? scanThreads(kernel.state.doc) : new Map();
  };

  const orphans = (): readonly Thread[] => {
    const kernel = live();
    if (!kernel || !store) return [];
    const marks = anchored();
    const index = blockIdKey.getState(kernel.state);
    return store.threads.getSnapshot().filter((thread) => {
      const { anchor } = thread;
      if (anchor.kind === "text") return !marks.has(thread.id);
      if (anchor.kind === "block") return (index?.get(anchor.blockId) ?? 0) === 0;
      return false;
    });
  };

  const anchorFor = (
    kernel: Kernel,
    target: CommentTarget,
  ): ThreadAnchor | readonly ThreadRange[] | null => {
    const { doc } = kernel.state;
    if (target === "page") return { kind: "page" };
    if (target === "selection") {
      const { blockId, ranges } = targetOfSelection(kernel.state) ?? {};
      return blockId !== undefined ? { kind: "block", blockId } : (ranges ?? null);
    }
    if ("blockId" in target) return { kind: "block", blockId: target.blockId };
    const ranges = withWords(doc, "ranges" in target ? target.ranges : [target.range]);
    return ranges.length > 0 ? ranges : null;
  };

  const ask = (target: FoundTarget): void => {
    commentSaving.load().catch(() => undefined); // asked for again when it is saved
    deps.emitter.emit("commentRequest", eventOf(target));
  };

  /** The open threads at a place, innermost first. */
  const openAt = (pos: number): readonly ThreadId[] => {
    const all = store?.threads.getSnapshot() ?? [];
    return api.threadsAt(pos).filter((id) => all.find((t) => t.id === id)?.resolved !== true);
  };

  const api: CommentsApi = {
    enabled,
    store,
    threads: store?.threads ?? EMPTY,
    canComment,
    anchored,
    threadsAt(pos) {
      const kernel = live();
      if (!kernel || !enabled) return [];
      return threadsAt(kernel.state.doc, pos ?? kernel.state.selection.head);
    },
    rangeOf: (threadId) => anchored().get(threadId)?.[0] ?? null,
    orphans,
    create(body, target = "selection") {
      const kernel = live();
      const allowed = canComment();
      const picked = kernel && allowed ? anchorFor(kernel, target) : null;
      // The document keeps changing while the store works: carry the ranges along.
      let ranges = picked && !("kind" in picked) ? picked : [];
      const stop = kernel?.onTransaction(({ transaction, appended }) => {
        for (const { mapping } of [transaction, ...appended])
          ranges = ranges.map((r) => ({ from: mapping.map(r.from, 1), to: mapping.map(r.to, -1) }));
      });
      const onSaved = (threadId: ThreadId): void => {
        mark(threadId, ranges, true);
        deps.emitter.emit("comment", { type: "created", threadId });
      };
      const thread = { store, allowed, doc: kernel?.state.doc, picked, body, onSaved };
      return saving((m) => m.saveThread(thread)).finally(stop);
    },
    attach: (threadId, range) => mark(threadId, [range], true),
    detach(threadId) {
      const done = mark(threadId, anchored().get(threadId) ?? [], false);
      if (done) deps.emitter.emit("comment", { type: "detached", threadId });
      return done;
    },
    remove: (threadId) =>
      saving((m) =>
        m.deleteThread(store, threadId, () => {
          api.detach(threadId);
          deps.emitter.emit("comment", { type: "removed", threadId });
        }),
      ),
    request(target) {
      const kernel = live();
      if (!kernel || !canComment()) return;
      const block = target && targetOfBlock(kernel.state, target.blockId);
      if (block) ask(block);
      else if (!target) kernel.dispatch(kernel.state.tr.setMeta(COMMENT_REQUEST_META, true));
    },
    open(asked, options) {
      const threadIds = typeof asked === "string" ? [asked] : asked;
      const thread = store?.threads.getSnapshot().find((t) => t.id === threadIds[0]);
      if (!thread || !live()) return false;
      const { anchor } = thread;
      const pos = api.rangeOf(thread.id)?.from;
      deps.emitter.emit("commentClick", {
        threadIds,
        ...(pos === undefined ? {} : { pos }),
        ...(anchor.kind === "block" ? { blockId: anchor.blockId } : {}),
        ...(options?.focus ? { focus: true } : {}),
      });
      return true;
    },
    highlighted: looks.active,
    highlight: looks.activate,
  };
  // `Mod-Alt-m` / `requestComment` raise the request through transaction meta; turn it into the typed event.
  const stop = deps.kernel()?.onTransaction(({ transaction }) => {
    const clicked = transaction.getMeta(COMMENT_CLICK_META);
    if (typeof clicked === "number") {
      const threadIds = openAt(clicked);
      if (threadIds.length > 0) deps.emitter.emit("commentClick", { threadIds, pos: clicked });
    }
    if (transaction.getMeta(COMMENT_REQUEST_META) !== true) return;
    const { from, to, head } = transaction.selection;
    const here = from === to ? openAt(head) : [];
    if (here.length > 0) {
      deps.emitter.emit("commentClick", { threadIds: here, pos: head, focus: true });
      return;
    }
    if (!modeAllows()) return;
    const kernel = live();
    const target = kernel && targetOfSelection(kernel.state);
    // Nothing there to comment on (an empty line, only a space) opens no composer: what is typed could not be saved.
    if (!target)
      deps.emitter.emit("notice", {
        code: "comment.noSelection",
        message: deps.t.t("comment.noSelection"),
        level: "info",
      });
    else ask(target);
  });
  const unfollow = store ? looks.follow(store.threads) : null;
  return {
    api,
    dispose: () => {
      stop?.();
      unfollow?.();
    },
  };
}
