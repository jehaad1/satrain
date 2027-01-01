import { useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { signOf } from "../geometry/block-boxes.ts";
import { createPositionService } from "../geometry/position-service.ts";
import { useCoarsePointer } from "../hooks/use-coarse-pointer.ts";
import { Overlay } from "../ui/overlay.tsx";
import { hasPanel } from "./panels.ts";
import type { Drafts } from "./reply-field.tsx";
import { ThreadCard } from "./thread-card.tsx";
import type { ThreadsAt } from "./thread-popover-lazy.tsx";
import { useThreads } from "./use-comments.ts";

// module-state-ok: immutable
const NONE: ReadonlySet<string> = new Set();

/**
 * The threads of the words somebody pressed, beside those words: to read, answer and resolve. The caret stays where the
 * press put it, so writing on in the text closes it; asked for with the keyboard, the line for an answer has the focus.
 */
export function ThreadPopover({
  initial,
}: {
  /** The press that loaded this chunk. */
  readonly initial: ThreadsAt;
}): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const [at, setAt] = useState<ThreadsAt | null>(initial);
  // Resolved with a press in here: done with. One that somebody else resolves stays, to be read and opened again.
  const [settled, setSettled] = useState(NONE);
  const taken = useRef<ThreadsAt | null>(initial);
  useEffect(() => {
    if (!initial || initial === taken.current) return;
    taken.current = initial;
    setSettled(NONE);
    setAt(initial);
  }, [initial]);
  const coarse = useCoarsePointer(window);
  const all = useThreads(editor);
  const drafts = useRef<Drafts>(new Map());
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  useEffect(
    () =>
      editor.on("commentClick", (next) => {
        if (hasPanel(editor)) return;
        setSettled(NONE);
        setAt(next);
      }),
    [editor],
  );
  const ids = at?.threadIds;
  const blockId = at?.blockId;
  useEffect(() => {
    editor.comments.highlight(ids ?? []);
    return () => editor.comments.highlight([]);
  }, [editor, ids]);
  useEffect(() => {
    if (!ids || !editor.isMounted) return;
    const { tiptap } = editor;
    const { dom } = tiptap.view;
    const close = (): void => setAt(null);
    // The words move when somebody writes before them: the place moves along.
    const follow = ({ transaction }: { transaction: typeof tiptap.state.tr }): void => {
      if (!transaction.docChanged) return;
      setAt((now) => now && { ...now, pos: transaction.mapping.map(now.pos ?? 0) });
    };
    // The caret went to other words.
    const leave = (): void => {
      if (blockId !== undefined || !tiptap.view.hasFocus()) return;
      const here = editor.comments.threadsAt();
      if (!ids.some((id) => here.includes(id))) close();
    };
    dom.addEventListener("beforeinput", close);
    tiptap.on("transaction", follow);
    tiptap.on("selectionUpdate", leave);
    return () => {
      dom.removeEventListener("beforeinput", close);
      tiptap.off("transaction", follow);
      tiptap.off("selectionUpdate", leave);
    };
  }, [editor, ids, blockId]);
  const shown = (ids ?? []).flatMap(
    (id) => all.find((thread) => thread.id === id && !(thread.resolved && settled.has(id))) ?? [],
  );
  const gone = at !== null && shown.length === 0;
  const inSight = useRef(ids);
  inSight.current = gone ? undefined : ids;
  useEffect(() => {
    if (!gone) return;
    setAt(null);
    // The button that was pressed went with it. A finger gets no keyboard for that.
    if (settled.size > 0 && !coarse && editor.isMounted) editor.focus();
  }, [gone, settled, coarse, editor]);
  const pos = at?.pos;
  const anchor = useMemo(() => {
    if (!editor.isMounted) return null;
    if (blockId !== undefined) return signOf(editor, blockId);
    return pos === undefined ? null : service.anchorFor(pos, pos);
  }, [editor, service, pos, blockId]);
  return (
    <Overlay
      open={at !== null && !gone}
      anchor={anchor}
      className="satrain-popover satrain-threads"
      role="dialog"
      label={editor.t.t("comment.title")}
      placement={blockId === undefined ? "bottom-start" : "bottom-end"}
      offset={8}
      sheet
      manageFocus={at?.focus === true}
      onDismiss={(how) => {
        setAt(null);
        if (how === "escape") editor.focus();
      }}
    >
      {shown.map((thread) => (
        <ThreadCard
          key={thread.id}
          editor={editor}
          thread={thread}
          orphaned={false}
          active={false}
          beside
          drafts={drafts.current}
          folds={() => inSight.current === ids}
          onResolve={() => setSettled((now) => new Set([...now, thread.id]))}
          reply={at?.focus === true && thread === shown[0]}
        />
      ))}
    </Overlay>
  );
}
