import type { SatrainEditor, Thread, ThreadAnchor } from "@satrain/core";
import { availableItems, labelOf } from "../blocks/catalog.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { useLeaving } from "../ui/leave.ts";
import { Button, IconButton } from "../ui/primitives.tsx";
import { CommentView, type UserLookup } from "./comment-view.tsx";
import { foldAway, passFocusOn } from "./fold.ts";
import { type Drafts, ReplyField } from "./reply-field.tsx";
import { useGuard } from "./use-guard.ts";

export type { UserLookup } from "./comment-view.tsx";

/** Props of {@link ThreadCard}. */
export interface ThreadCardProps {
  readonly editor: SatrainEditor;
  readonly thread: Thread;
  readonly orphaned: boolean;
  readonly active: boolean;
  readonly users?: UserLookup;
  readonly onJump?: (thread: Thread) => void;
  /** It stands beside its words in the text: they are not repeated, and nothing leads to them. */
  readonly beside?: boolean;
  /** Where answers that were not sent are kept. */
  readonly drafts?: Drafts;
  /** One of many in a small space: the line for an answer comes with the chosen thread. */
  readonly brief?: boolean;
  /** Begin with an answer: the line for it has the focus. */
  readonly reply?: boolean;
  /** Asked when it is taken away: did it alone leave its list (then what is under it moves up softly), or all of them? */
  readonly folds?: () => boolean;
  /** "Resolve" was pressed here. */
  readonly onResolve?: () => void;
}

/** What to do with a thread whose words are gone: on to the selected ones, or away. */
function OrphanActions({
  editor,
  thread,
  run,
}: {
  readonly editor: SatrainEditor;
  readonly thread: Thread;
  readonly run: (work: () => Promise<unknown>) => Promise<boolean>;
}): React.JSX.Element {
  const t = withAllMessages(editor.t);
  const selection = editor.isMounted ? editor.selection.range() : null;
  return (
    <>
      <p className="satrain-thread__hint">{t.t("comment.orphanHint")}</p>
      <div className="satrain-thread__actions">
        {selection && !selection.empty ? (
          <Button
            onClick={() => {
              editor.comments.attach(thread.id, { from: selection.from, to: selection.to });
            }}
          >
            {t.t("comment.reattach")}
          </Button>
        ) : null}
        {editor.comments.store?.can("delete", thread) ? (
          <Button onClick={() => void run(() => editor.comments.remove(thread.id))}>
            {t.t("comment.delete")}
          </Button>
        ) : null}
      </div>
    </>
  );
}

/** "Table", "Image": what the thread is about when there are no words to quote. */
function placeName(editor: SatrainEditor, anchor: ThreadAnchor): string {
  const { t } = withAllMessages(editor.t);
  if (anchor.kind !== "block") return t("comment.page");
  const type = editor.blocks.list().find((b) => b.id === anchor.blockId)?.type;
  const item = type && availableItems(editor).find((i) => i.id === type);
  return item ? labelOf(editor, item) : t("comment.block");
}

/** One thread: the words it is about, its comments, a reply, resolve and reopen, and (for orphans) re-attach. */
export function ThreadCard({
  editor,
  thread,
  orphaned,
  active,
  users,
  onJump,
  beside = false,
  drafts,
  brief = false,
  reply = false,
  folds,
  onResolve,
}: ThreadCardProps): React.JSX.Element {
  const store = editor.comments.store;
  const t = withAllMessages(editor.t);
  const [failed, run] = useGuard();
  const attach = useLeaving<HTMLElement>((el) => {
    if (!folds?.()) return null;
    passFocusOn(el);
    return foldAway(el);
  });
  const quote = thread.anchor.kind === "text" ? thread.anchor.quote : null;
  const settle = store?.can("resolve", thread) ? (
    <IconButton
      icon={thread.resolved ? "undo" : "check"}
      label={thread.resolved ? t.t("comment.reopen") : t.t("comment.resolve")}
      onClick={(e) => {
        // The next thread comes to where this one was: the second press of a double click is not meant for it.
        if (e.detail > 1) return;
        if (!thread.resolved) onResolve?.();
        void run(() => store.resolve(thread.id, !thread.resolved));
      }}
    />
  ) : null;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: with the keys it is the button with the words, in the card
    <article
      ref={attach}
      className="satrain-thread"
      data-active={active ? "" : undefined}
      data-resolved={thread.resolved ? "" : undefined}
      data-orphaned={orphaned ? "" : undefined}
      aria-label={t.t("comment.thread")}
      data-thread={thread.id}
      // The whole card leads to its words, not only the button with them; what is in it keeps its own press.
      onClick={(e) => {
        const on = e.target instanceof Element ? e.target : null;
        if (orphaned || on?.closest("button, a, input, [contenteditable=true]")) return;
        if (getSelection()?.isCollapsed !== false) onJump?.(thread);
      }}
    >
      {beside ? null : (
        <div className="satrain-thread__head">
          <button
            type="button"
            className="satrain-thread__anchor"
            onClick={() => onJump?.(thread)}
            disabled={orphaned}
            data-tip={t.t("comment.jump")}
          >
            {quote ? <q dir="auto">{quote}</q> : <span>{placeName(editor, thread.anchor)}</span>}
          </button>
          {settle}
        </div>
      )}
      <ol className="satrain-thread__comments">
        {thread.comments.map((c, i) => (
          <CommentView
            key={c.id}
            editor={editor}
            thread={thread}
            comment={c}
            users={users}
            end={beside && i === 0 ? settle : null}
          />
        ))}
      </ol>
      {store?.can("reply", thread) &&
      !thread.resolved &&
      (!brief || active || drafts?.has(thread.id)) ? (
        <ReplyField
          editor={editor}
          threadId={thread.id}
          drafts={drafts}
          autoFocus={reply}
          onSubmit={(body) => run(() => store.reply(thread.id, body))}
        />
      ) : null}
      {orphaned ? <OrphanActions editor={editor} thread={thread} run={run} /> : null}
      {failed ? (
        <p role="alert" className="satrain-thread__error">
          {t.t("comment.failed")}
        </p>
      ) : null}
    </article>
  );
}
