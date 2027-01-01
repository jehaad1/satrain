import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useEditorContext } from "../context/editor-context.tsx";
import { type BlockBox, followBlocks } from "../geometry/block-boxes.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { Icon } from "../ui/icon.tsx";
import { isOnBlock, useThreads } from "./use-comments.ts";

// module-state-ok: immutable
const NONE: readonly string[] = [];
// module-state-ok: immutable
const NOWHERE: ReadonlyMap<string, BlockBox> = new Map();
/** A sign with its distance to the block needs so much page beside it, px (`[data-flag-commented]` in the styles). */
const ROOM = 44;

/**
 * A picture, a table or a line has no words to mark: a small sign stands at its corner, and opens its threads. The signs
 * are over the text and never in it, and scroll with it.
 */
export function BlockThreads(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const threads = useThreads(editor);
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const [boxes, setBoxes] = useState(NOWHERE);
  const { highlighted } = editor.comments;
  const lit = useSyncExternalStore(highlighted.subscribe, highlighted.getSnapshot, () => NONE);
  const byBlock = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const { id, anchor } of threads.filter(isOnBlock))
      if (anchor.kind === "block")
        out.set(anchor.blockId, [...(out.get(anchor.blockId) ?? []), id]);
    return out;
  }, [threads]);
  const ids = [...byBlock.keys()].join(" ");
  useEffect(
    () => (layer ? followBlocks(editor, layer, ids ? ids.split(" ") : [], setBoxes) : undefined),
    [editor, layer, ids],
  );
  const crowded = [...boxes]
    .filter(([id, box]) => byBlock.has(id) && box.words && box.beside < ROOM)
    .map(([id]) => id)
    .join(" ");
  useEffect(() => {
    if (!crowded) return;
    editor.flags.set("commented", crowded.split(" "));
    return () => editor.flags.clear("commented");
  }, [editor, crowded]);
  const host = editor.isMounted ? editor.tiptap.view.dom.parentElement : null;
  if (!host) return null;
  const label = withAllMessages(editor.t).t("comment.title");
  return createPortal(
    <div ref={setLayer} className="satrain-block-threads" dir={editor.dir}>
      {[...byBlock].map(([blockId, threadIds]) => {
        const box = boxes.get(blockId);
        if (!box) return null;
        const count = threadIds.length;
        return (
          <div
            key={blockId}
            className="satrain-block-thread"
            data-block-comments={blockId}
            dir={box.words && box.beside < ROOM ? box.dir : undefined}
            data-active={threadIds.some((id) => lit.includes(id)) ? "" : undefined}
            data-words={box.words ? "" : undefined}
            data-inside={box.beside < ROOM ? (box.words ? "words" : "") : undefined}
            style={{
              translate: `${box.x}px ${box.y}px`,
              inlineSize: box.width,
              blockSize: box.height,
            }}
          >
            <button
              type="button"
              className="satrain-block-thread__sign"
              // The text keeps the caret; the thread opens beside the sign.
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => editor.comments.open(threadIds, { focus: e.detail === 0 })}
            >
              <Icon name="comment" />
              <span className="satrain-sr-only">{label}</span>
              {count > 1 ? <span>{editor.t.number(count)}</span> : null}
            </button>
          </div>
        );
      })}
    </div>,
    host,
  );
}
