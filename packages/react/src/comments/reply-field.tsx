import type { JSONObject, SatrainEditor } from "@satrain/core";
import { useState } from "react";
import { withAllMessages } from "../i18n/all-messages.ts";
import { CommentComposer } from "./comment-composer.tsx";

/** What was written under a thread and not sent, by thread. */
export type Drafts = Map<string, JSONObject>;

/**
 * The line under a thread. It is only drawn until somebody wants to write in it: an editor for each thread of a long list
 * would cost more than the list.
 */
export function ReplyField({
  editor,
  threadId,
  drafts,
  autoFocus = false,
  onSubmit,
}: {
  readonly editor: SatrainEditor;
  readonly threadId: string;
  readonly drafts?: Drafts | undefined;
  readonly autoFocus?: boolean;
  readonly onSubmit: (body: JSONObject) => Promise<boolean>;
}): React.JSX.Element {
  const [asked, setAsked] = useState(autoFocus);
  const draft = drafts?.get(threadId);
  const t = withAllMessages(editor.t);
  const placeholder = t.t("comment.replyPlaceholder");
  if (!asked && !draft)
    return (
      <button
        type="button"
        className="satrain-composer satrain-composer--line satrain-composer__ask"
        onClick={() => setAsked(true)}
        onFocus={(e) => {
          // With Tab the field is entered; a press does the same with its click.
          if (e.currentTarget.matches(":focus-visible")) setAsked(true);
        }}
      >
        <span className="satrain-composer__input">{placeholder}</span>
      </button>
    );
  return (
    <CommentComposer
      host={editor}
      autoFocus={asked}
      compact
      placeholder={placeholder}
      submitLabel={t.t("comment.reply")}
      {...(draft ? { initial: draft } : {})}
      onLeave={(body) => {
        if (body) drafts?.set(threadId, body);
        else drafts?.delete(threadId);
      }}
      onSubmit={onSubmit}
    />
  );
}
