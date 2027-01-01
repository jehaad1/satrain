import type { Thread } from "@satrain/core";
import { useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { usePhone } from "../hooks/use-phone.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { Icon } from "../ui/icon.tsx";
import { Overlay } from "../ui/overlay.tsx";
import { Tooltip } from "../ui/tooltip.tsx";
import { ThreadList } from "./thread-list.tsx";
import { useThreads } from "./use-comments.ts";

/** See `CommentsButtonGate`. */
export function CommentsButton(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const threads = useThreads(editor);
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  const openThere = (thread: Thread): void => {
    setOpen(false);
    editor.comments.open(thread.id);
  };
  const button = useRef<HTMLButtonElement>(null);
  const label = withAllMessages(editor.t).t("comment.title");
  const count = threads.filter((thread) => !thread.resolved).length;
  return (
    <>
      <Tooltip label={label}>
        <button
          ref={button}
          type="button"
          className="satrain-page-button satrain-comments-button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((now) => !now)}
        >
          <Icon name="comment" />
          <span className="satrain-sr-only">{label}</span>
          {count > 0 ? <span>{editor.t.number(count)}</span> : null}
        </button>
      </Tooltip>
      <Overlay
        open={open}
        anchor={button.current}
        className="satrain-popover satrain-comments-pop"
        role="dialog"
        label={label}
        placement="bottom-end"
        offset={6}
        sheet
        manageFocus
        onDismiss={() => setOpen(false)}
      >
        <ThreadList editor={editor} floating onOpen={phone ? openThere : undefined} />
      </Overlay>
    </>
  );
}
