import type { SatrainEditor } from "../editor/types.ts";
import { createIdGenerator } from "../ids/generate.ts";
import { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { hashJSON } from "../stores/hash.ts";
import { createDraftSync, type DraftSync } from "./draft.ts";
import { measure, mentionsOf } from "./measure.ts";
import { createAttachmentTray } from "./tray.ts";
import type {
  ChatComposerOptions,
  ChatComposerState,
  ChatMessage,
  SubmitBlock,
  SubmitOutcome,
} from "./types.ts";
import { createTypingReporter } from "./typing.ts";

/** The keyboard event fields the composer reads (so it works with DOM, React and test events alike). */
export interface KeyEventLike {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  /** IME composition in progress. */
  readonly isComposing?: boolean;
  /** `229` is what some browsers report for the key that ends a composition. */
  readonly keyCode?: number;
}

/** Headless chat composer: send semantics, drafts, attachments, limits, typing, quoting. */
export interface ChatComposer {
  /** Stable snapshot (same object until something changes): feed it to `useSyncExternalStore`. */
  state(): ChatComposerState;
  subscribe(listener: () => void): () => void;
  /**
   * Feed a `keydown` to the composer BEFORE the editor sees it. Returns `true` when it was handled (send / cancel) and
   * the caller must `preventDefault()` + stop propagation; `false` leaves the key to the editor (newline, IME…).
   */
  handleKeyDown(event: KeyEventLike): boolean;
  submit(): Promise<SubmitOutcome>;
  addFiles(files: readonly File[]): ReturnType<ReturnType<typeof createAttachmentTray>["addFiles"]>;
  removeAttachment(id: string): void;
  retryAttachment(id: string): boolean;
  /** Insert a quoted block with attribution at the top of the draft (reply). */
  quote(ref: { readonly author: string; readonly text: string }): void;
  /** Switch conversation: the current draft is saved under the old key, the new one restored. */
  setDraftKey(key: string): Promise<void>;
  /** The composer lost focus / was hidden: report "not typing", write the draft now. */
  blur(): void;
  destroy(): void;
}

const EMPTY: JSONObject = { type: "doc", content: [{ type: "paragraph" }] };
const STRUCTURED = ["codeBlock", "bulletList", "orderedList", "taskList"] as const;

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : String(error);

/** Create a composer around an editor (profile `chat`, `comment` or any other). */
export function createChatComposer(
  editor: SatrainEditor,
  options: ChatComposerOptions,
): ChatComposer {
  const submitOn = options.submitOn ?? "enter";
  const edit = options.mode === "edit";
  const limits = options.limits ?? {};
  const listeners = new Set<() => void>();
  const newKey = createIdGenerator();
  const tray = createAttachmentTray({
    uploader: options.uploader,
    transport: options.transport,
    max: limits.attachments ?? 10,
  });
  let status: "idle" | "sending" | "error" = "idle";
  let error: string | null = null;
  let snapshot: ChatComposerState | null = null;
  let locked = false;
  let destroyed = false;
  let lastAttempt: { readonly hash: string; readonly key: string } | null = null;
  let draftFailed = false;

  const invalidate = (): void => {
    snapshot = null;
    for (const l of [...listeners]) l();
  };
  /** The messages on their way: out of the composer already, but not gone until they have arrived. */
  let away: readonly JSONObject[] = [];
  /** The one before has arrived (messages go one after another, in the order they were written). */
  let arrived: Promise<boolean> = Promise.resolve(true);
  /** All that would be lost if this page went away now. */
  const written = (): JSONObject | null => {
    const all = editor.isEmpty() ? away : [...away, editor.getJSON()];
    const [first] = all;
    if (!first || all.length === 1) return first ?? null;
    const blocks = all.flatMap((doc) => (Array.isArray(doc["content"]) ? doc["content"] : []));
    return { ...first, content: blocks };
  };
  const typing = options.onTypingChange
    ? createTypingReporter(options.onTypingChange, options.typingThrottleMs)
    : null;
  const draft: DraftSync | null =
    options.draft && !edit
      ? createDraftSync(
          options.draft.store,
          options.draft.key,
          {
            read: written,
            onFailure(failed) {
              draftFailed = failed;
              invalidate();
            },
          },
          options.draft.debounceMs,
        )
      : null;

  const compute = (): ChatComposerState => {
    const m = measure(editor, limits, tray.items().length);
    const items = tray.items();
    const hasDone = items.some((i) => i.status === "done");
    const uploading = items.some((i) => i.status === "uploading");
    const failed = items.some((i) => i.status === "failed");
    const empty = m.empty && !hasDone;
    const over = m.over;
    const blocked =
      options.disabled === true ||
      status === "sending" ||
      empty ||
      Object.values(over).some(Boolean) ||
      failed ||
      (uploading && options.awaitUploads === "block");
    return {
      status,
      error,
      canSend: !blocked,
      empty,
      get characters() {
        return m.counts().characters;
      },
      get words() {
        return m.counts().words;
      },
      get mentions() {
        return m.counts().mentions;
      },
      over,
      nearLimit: m.nearLimit,
      attachments: items,
      draftError: draftFailed,
    };
  };

  // `change` is debounced (idle 400 ms); typing indicators and drafts need the edit itself. `selectionChange` is
  // emitted synchronously after every document change, and `version` tells an edit from a caret move.
  let seenVersion = editor.version;
  const onEdit = (): void => {
    if (editor.version === seenVersion) return;
    seenVersion = editor.version;
    typing?.keystroke();
    draft?.touch();
    if (status === "error") {
      status = "idle"; // editing after a failure starts a new attempt
      error = null;
    }
    invalidate();
  };
  /** Replace the content without counting it as the user typing. */
  const replace = (content: JSONObject, options?: { keepHistory?: boolean }): void => {
    editor.setContent(content, options);
    seenVersion = editor.version;
  };

  // Side effects (editor/tray subscriptions, draft restore) live between attach() and detach(). React strict mode
  // builds a discarded twin that is never subscribed to, so it never attaches and cannot double-report.
  let detachers: readonly (() => void)[] = [];
  const attach = (): void => {
    if (detachers.length > 0 || destroyed) return;
    seenVersion = editor.version;
    detachers = [
      editor.subscribe(invalidate),
      tray.subscribe(invalidate),
      editor.on("selectionChange", onEdit),
      editor.on("blur", () => composer.blur()),
    ];
    if (draft) {
      // Restore without clobbering anything the user already typed while the store was answering.
      void draft.restore().then((stored) => {
        if (stored && detachers.length > 0 && editor.isEmpty()) replace(stored);
      });
    }
  };
  const detach = (): void => {
    for (const off of detachers) off();
    detachers = [];
    typing?.stop();
    void draft?.flush();
  };

  const snapshotMessage = (): ChatMessage => {
    const json = editor.getJSON();
    const attachments = tray.done();
    const hash = hashJSON({ json, a: attachments.map((a) => a.id) });
    // A retry of unchanged content reuses its key so the host can recognize the duplicate (EC-CHT-03).
    const key = lastAttempt?.hash === hash ? lastAttempt.key : newKey();
    lastAttempt = { hash, key };
    return {
      json,
      markdown: editor.getMarkdown().output,
      text: editor.getText(),
      attachments,
      mentions: mentionsOf(json),
      idempotencyKey: key,
    };
  };

  const block = (reason: SubmitBlock): SubmitOutcome => ({ sent: false, reason });

  /** Why nothing is sent now. */
  const refusal = (): SubmitBlock | null => {
    if (destroyed || options.disabled) return "disabled";
    // Double-send guard (EC-CHT-04), synchronous; files on their way are still in the tray and belong to that message.
    if (locked || (away.length > 0 && tray.items().length > 0)) return "pending";
    const now = composer.state();
    if (now.empty && tray.pending() === 0) return away.length > 0 ? "pending" : "empty";
    if (Object.values(now.over).some(Boolean)) return "over-limit";
    return tray.pending() > 0 && options.awaitUploads === "block" ? "uploading" : null;
  };
  const onArrived = async (message: ChatMessage, from: string | undefined): Promise<void> => {
    away = away.slice(1);
    if (edit) replace(EMPTY);
    for (const file of message.attachments) tray.remove(file.id);
    if (lastAttempt?.key === message.idempotencyKey) lastAttempt = null;
    if (away.length === 0) status = "idle";
    await draft?.clear(from);
    if (written()) draft?.touch();
  };
  /** Everything that did not arrive is in the composer again, in order, in front of what was typed since. */
  const onFailed = (e: unknown, from: string | undefined): string => {
    const reason = messageOf(e);
    const back = away.length > 0 ? written() : null;
    away = [];
    arrived = Promise.resolve(true);
    // In another conversation by now: the message waits in the draft of its own.
    const here = draft?.key === from;
    status = here ? "error" : "idle";
    error = here ? reason : null;
    if (back && !destroyed) {
      replace(back);
      draft?.touch();
      if (editor.isFocused) editor.focus("end");
    }
    return reason;
  };

  const composer: ChatComposer = {
    state: () => {
      snapshot ??= compute();
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      if (options.attach === "onSubscribe") attach();
      return () => {
        listeners.delete(listener);
        if (options.attach === "onSubscribe" && listeners.size === 0) detach();
      };
    },
    handleKeyDown(event) {
      if (event.isComposing || event.keyCode === 229) return false; // never send on a composition key (EC-CHT-02)
      if (event.key === "Escape" && edit && options.onCancel) {
        options.onCancel();
        return true;
      }
      if (event.key !== "Enter" || event.altKey) return false;
      const mod = event.ctrlKey === true || event.metaKey === true;
      const wantsSend = mod || edit || (submitOn === "enter" && event.shiftKey !== true);
      if (!wantsSend) return false;
      // Plain Enter inside code / lists keeps its editing meaning; ⌘/Ctrl+Enter always sends.
      if (!mod && STRUCTURED.some((name) => editor.isActive(name))) return false;
      if (submitOn === "mod-enter" && !mod && !edit) return false;
      void composer.submit();
      return true;
    },
    async submit() {
      const refused = refusal();
      if (refused) return block(refused);
      status = "sending";
      error = null;
      const from = draft?.key;
      // What is sent waits for its files (or is an edit of something sent before): it must not change under them.
      let held = editor.mode === "edit" && (edit || tray.pending() > 0);
      locked = edit || tray.pending() > 0;
      if (held) editor.setMode("readOnly");
      const release = (): void => {
        locked = false;
        if (held) editor.setMode("edit");
        held = false;
      };
      invalidate();
      try {
        if (locked) await tray.settled();
        if (tray.failed() > 0) throw new SatrainError("E_IO", editor.t.t("chat.uploadFailed"));
        const message = snapshotMessage();
        if (message.text.trim() === "" && message.attachments.length === 0) {
          status = "idle";
          return block("empty");
        }
        typing?.stop();
        if (!edit) {
          // Room for the next message at once: nobody waits for the network to go on writing.
          release();
          away = [...away, message.json];
          replace(EMPTY);
          invalidate();
        }
        const before = arrived;
        const sending = before.then((ok) => {
          if (!ok) throw new Error(error ?? "");
          return options.onSubmit(message);
        });
        arrived = sending.then(
          () => true,
          () => false,
        );
        await sending;
        await onArrived(message, from);
        return { sent: true, message } as const;
      } catch (e) {
        return { sent: false, reason: "failed", error: onFailed(e, from) } as const;
      } finally {
        release();
        invalidate();
      }
    },
    addFiles: (files) => tray.addFiles(files),
    removeAttachment: (id) => tray.remove(id),
    retryAttachment: (id) => tray.retry(id),
    quote(ref) {
      const lines = ref.text.split("\n").filter((l) => l !== "");
      const para = (text: string): JSONObject => ({
        type: "paragraph",
        content: [{ type: "text", text }],
      });
      const quoteNode: JSONObject = {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: ref.author, marks: [{ type: "bold" }] }],
          },
          ...lines.map(para),
        ],
      };
      const current = editor.getJSON({ compact: false });
      const body = Array.isArray(current["content"]) ? (current["content"] as JSONObject[]) : [];
      const rest = editor.isEmpty() ? [{ type: "paragraph" }] : body;
      replace({ type: "doc", content: [quoteNode, ...rest] }, { keepHistory: true });
      editor.focus("end");
    },
    async setDraftKey(key) {
      if (!draft) return;
      await draft.setKey(key);
      away = [];
      replace(EMPTY);
      const stored = await draft.restore();
      if (stored && editor.isEmpty()) replace(stored);
    },
    blur() {
      typing?.stop();
      void draft?.flush();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      detach();
      typing?.dispose();
      draft?.dispose();
      tray.dispose();
      listeners.clear();
    },
  };

  if (options.attach !== "onSubscribe") attach();
  return composer;
}
