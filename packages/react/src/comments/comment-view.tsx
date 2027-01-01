import { type Comment, presenceColors, type SatrainEditor, type Thread } from "@satrain/core";
import { type CSSProperties, useRef, useState } from "react";
import { ContentClient as Content } from "../components/content-client.tsx";
import { withAllMessages } from "../i18n/all-messages.ts";
import { isoOf, when } from "../i18n/when.ts";
import { IconButton } from "../ui/primitives.tsx";
import { CommentComposer } from "./comment-composer.tsx";
import { useGuard } from "./use-guard.ts";

/** How to show a comment's author (default: the raw user id). `color`: a hex color, for the initial. */
export type UserLookup = (
  id: string,
) => { readonly name: string; readonly avatarUrl?: string; readonly color?: string } | undefined;

const initial = (name: string): string => [...name.trim()].slice(0, 1).join("").toLocaleUpperCase();

function Avatar({ name, user }: { name: string; user: ReturnType<UserLookup> }): React.JSX.Element {
  const paint = user?.color ? presenceColors(user.color) : null;
  const style = paint
    ? ({
        "--satrain-presence-color": paint.color,
        "--satrain-presence-ink": paint.ink,
      } as CSSProperties) // as-ok: custom properties
    : undefined;
  return (
    <span className="satrain-avatar" aria-hidden="true" style={style}>
      {user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initial(name)}
    </span>
  );
}

/** Taking a comment away cannot be undone, so the first press only asks: the button turns into the word. */
function DeleteButton({
  label,
  onDelete,
}: {
  readonly label: string;
  readonly onDelete: () => void;
}): React.JSX.Element {
  const [asked, setAsked] = useState(false);
  return asked ? (
    <button
      ref={(el) => el?.focus()}
      type="button"
      className="satrain-btn satrain-comment-item__sure"
      onClick={onDelete}
      // Safari takes the focus off a button that is pressed: the question would be gone before the answer.
      onMouseDown={(e) => e.preventDefault()}
      onBlur={() => setAsked(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        setAsked(false);
      }}
    >
      {label}
    </button>
  ) : (
    <IconButton icon="trash" label={label} onClick={() => setAsked(true)} />
  );
}

/** One comment of a thread: who, when, what, and (under the pointer, or always for a finger) edit and delete. */
export function CommentView({
  editor,
  thread,
  comment,
  users,
  end = null,
}: {
  editor: SatrainEditor;
  thread: Thread;
  comment: Comment;
  users: UserLookup | undefined;
  /** Something at the end of the first line that is always there. */
  end?: React.ReactNode;
}): React.JSX.Element {
  const store = editor.comments.store;
  const [editing, setEditing] = useState(false);
  const draft = useRef(comment.body);
  const [failed, guard] = useGuard();
  // Who the host knows goes before who the store wrote down.
  const user = users?.(comment.authorId) ?? comment.author;
  const author = user?.name ?? comment.authorId;
  const t = withAllMessages(editor.t);
  return (
    <li className="satrain-comment-item">
      <Avatar name={author} user={user} />
      <div className="satrain-comment-item__head">
        <span className="satrain-comment-item__author">{author}</span>
        <time dateTime={isoOf(comment.createdAt)} title={when(editor, comment.createdAt, true)}>
          {when(editor, comment.createdAt)}
        </time>
        {comment.editedAt ? <span>{t.t("comment.edited")}</span> : null}
        {!editing && store ? (
          <span className="satrain-comment-item__actions">
            {store.can("edit", thread, comment) ? (
              <IconButton
                icon="pencil"
                label={t.t("comment.edit")}
                onClick={() => {
                  draft.current = comment.body;
                  setEditing(true);
                }}
              />
            ) : null}
            {store.can("delete", thread, comment) ? (
              <DeleteButton
                label={t.t("comment.delete")}
                onDelete={() =>
                  void guard(() =>
                    thread.comments.length <= 1
                      ? editor.comments.remove(thread.id)
                      : store.delete(thread.id, comment.id),
                  )
                }
              />
            ) : null}
          </span>
        ) : null}
        {end}
      </div>
      {editing ? (
        <CommentComposer
          host={editor}
          initial={draft.current}
          submitLabel={t.t("comment.save")}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            const ok = await guard(
              () => store?.edit(thread.id, comment.id, body) ?? Promise.resolve(),
            );
            if (ok) setEditing(false);
            return ok;
          }}
        />
      ) : (
        <Content
          content={comment.body}
          preset="comment"
          lang={editor.locale}
          className="satrain-comment-item__body"
        />
      )}
      {failed ? (
        <p role="alert" className="satrain-comment-item__error">
          {t.t("comment.failed")}
        </p>
      ) : null}
    </li>
  );
}
