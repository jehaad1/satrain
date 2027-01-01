import type { EventMap, JSONObject, SatrainEditor } from "@satrain/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { blockElement } from "../geometry/block-boxes.ts";
import { blockEdge } from "../geometry/block-edge.ts";
import { holdSelection } from "../geometry/hold-selection.ts";
import { createPositionService } from "../geometry/position-service.ts";
import { Popover } from "../ui/popover.tsx";
import { CommentComposer } from "./comment-composer.tsx";

/** What a comment is asked for. */
export type CommentTarget = EventMap["commentRequest"];

const rangesOf = (target: CommentTarget): readonly { from: number; to: number }[] =>
  target.ranges ?? [{ from: target.from, to: target.to }];

/** Behind the last of the words: the range of a cell ends behind its line, where the next cell is as near. */
function lastWords(editor: SatrainEditor, ranges: ReturnType<typeof rangesOf>): number {
  const { from, to } = ranges.at(-1) ?? { from: 0, to: 0 };
  const { doc } = editor.tiptap.state;
  let end = to;
  while (end > from && !doc.resolve(end).parent.isTextblock) end--;
  return end;
}

/**
 * The floating composer for "comment on the selection" (`Mod-Alt-m`, the toolbar button, the bubble). Opens on the
 * editor's `commentRequest` event, creates the thread through `editor.comments.create` and closes on success. What was
 * written is there again when it was closed with `Esc` or by a press elsewhere.
 */
export function CommentComposerPopover({
  initial = null,
}: {
  /** The request that loaded this chunk (its event has already been sent). */
  readonly initial?: CommentTarget | null;
}): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const [target, setTarget] = useState<CommentTarget | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const taken = useRef<CommentTarget | null>(initial);
  useEffect(() => {
    if (!initial || initial === taken.current) return;
    taken.current = initial;
    setError(null);
    setTarget(initial);
  }, [initial]);
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  useEffect(
    () =>
      editor.on("commentRequest", (asked) => {
        setError(null);
        setTarget(asked);
      }),
    [editor],
  );
  // The words a comment is about stay marked while it is written, wherever others move them meanwhile.
  const blockId = target?.blockId;
  const ranges = useMemo(() => (target && !target.blockId ? rangesOf(target) : []), [target]);
  useEffect(() => {
    if (ranges.length === 0 || !editor.isMounted) return;
    return holdSelection(editor, ranges);
  }, [editor, ranges]);
  useEffect(() => {
    const { tiptap } = editor;
    const follow = ({ transaction }: { transaction: typeof tiptap.state.tr }): void => {
      if (!transaction.docChanged) return;
      const { mapping } = transaction;
      const move = <T extends { readonly from: number; readonly to: number }>(at: T): T => ({
        ...at,
        from: mapping.map(at.from, 1),
        to: mapping.map(at.to, -1),
      });
      setTarget(
        (at) => at && { ...move(at), ...(at.ranges ? { ranges: at.ranges.map(move) } : {}) },
      );
    };
    tiptap.on("transaction", follow);
    return () => void tiptap.off("transaction", follow);
  }, [editor]);
  const anchor = useMemo(() => {
    if (!editor.isMounted) return null;
    if (blockId === undefined)
      return ranges[0] ? service.anchorFor(ranges[0].from, ranges[0].to, "last-line") : null;
    const el = blockElement(editor, blockId);
    return el && blockEdge(el, editor.dir === "rtl", 0);
  }, [editor, service, ranges, blockId]);
  const draft = useRef<JSONObject | null>(null);
  const settled = useRef(false);
  if (!editor.comments.store) return null;
  const close = (): void => {
    setTarget(null);
    editor.focus();
  };
  return (
    <Popover
      open={target !== null}
      anchor={anchor}
      label={editor.t.t("comment.add")}
      placement="bottom-start"
      offset={8}
      onDismiss={() => setTarget(null)}
    >
      {target ? (
        <>
          <CommentComposer
            host={editor}
            placeholder={editor.t.t("comment.placeholder")}
            {...(draft.current ? { initial: draft.current } : {})}
            onLeave={(body) => {
              draft.current = settled.current ? null : body;
              settled.current = false;
            }}
            onCancel={(how) => {
              settled.current = how === "button";
              close();
            }}
            onSubmit={async (body) => {
              const result = await editor.comments.create(
                body,
                blockId === undefined ? { ranges } : { blockId },
              );
              if (!result.ok) {
                setError(editor.t.t("comment.failed"));
                return false;
              }
              settled.current = true;
              // Said: the words are marked now, and the toolbar has no reason to come back over them.
              if (blockId === undefined) editor.selection.set(lastWords(editor, ranges));
              close();
              return true;
            }}
          />
          {error ? (
            <p role="alert" className="satrain-comment-item__error">
              {error}
            </p>
          ) : null}
        </>
      ) : null}
    </Popover>
  );
}
