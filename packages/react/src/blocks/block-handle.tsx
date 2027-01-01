import { useContext, useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { attachFlow } from "../geometry/flow.ts";
import { HANDLE_EDGE, handleAnchor } from "../geometry/handle-anchor.ts";
import {
  attachHandleHover,
  gapOf,
  type HandleHover,
  type Hovered,
} from "../geometry/handle-hover.ts";
import type { HoverSeed } from "../geometry/hover-zone.ts";
import { IconsContext } from "../ui/icon.tsx";
import { Overlay } from "../ui/overlay.tsx";
import { IconButton } from "../ui/primitives.tsx";
import { chosenBlocks } from "./chosen-blocks.ts";
import { type DragSession, startBlockDrag } from "./drag-engine.ts";

/**
 * Block handle: "+" (add below) and a grip (drag to move, click for the block menu) next to the hovered block.
 * Appears after 80 ms of hover and hides 150 ms after leaving (hysteresis), never while typing or dragging.
 * The hover row of a block is the whole width of the column, the gutter where the handle lives and a little past the
 * line's end, and the air between two blocks belongs to the nearer one (EC-HND-04). It never lies on the text: where
 * the margin has no room for the row the grip stands alone, and where that does not fit either the handle stays away
 * (on touch the docked toolbar carries it, EC-HND-03). It belongs to the block under the pointer, asked again after every
 * change of the page and once more when it is pressed (`geometry/handle-hover.ts`, EC-HND-09 to 11).
 */
export function BlockHandle({
  seed,
}: {
  /** The pointer as the lazy gate saw it while this chunk was loading (hover that happened before mount). */
  readonly seed?: HoverSeed;
}): React.JSX.Element | null {
  const {
    editor,
    dir,
    rootRef,
    portalHost,
    announce,
    openBlockMenu,
    closeBlockMenu,
    blockMenu,
    classNames,
  } = useEditorContext();
  const icons = useContext(IconsContext);
  const [hover, setHover] = useState<Hovered | null>(null);
  /** The press has become a drag: only then the handle goes, a click must not make it blink. */
  const [lifted, setLifted] = useState(false);
  const session = useRef<DragSession | null>(null);
  useEffect(() => () => session.current?.cancel("unmount"), []);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const menuOpen = blockMenu !== null;
  const held = useRef(false);
  held.current = menuOpen;
  const hovering = useRef<HandleHover | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const flow = attachFlow(editor);
    const rule = attachHandleHover({
      editor,
      root,
      rtl: dir === "rtl",
      seed,
      row: () => rowRef.current,
      held: () => held.current,
      show: setHover,
    });
    hovering.current = rule;
    return () => {
      hovering.current = null;
      rule.destroy();
      flow.destroy();
    };
  }, [editor, rootRef, dir, seed]);
  // The menu closed: the handle goes to the block the pointer is over now.
  useEffect(() => {
    if (!menuOpen) hovering.current?.again();
  }, [menuOpen]);

  if (!hover || !editor.isEditable || (blockMenu && blockMenu.id !== hover.id)) return null;
  const t = editor.t;
  const rtl = dir === "rtl";
  const anchor = handleAnchor(hover.el, hover.type, rtl);

  const addBelow = (e: React.MouseEvent): void => {
    // A click by the keyboard or a screen reader has no place: it means the block the handle was put up for.
    const block = e.detail === 0 ? hover : hovering.current?.pressed(e);
    const ref = block && editor.blocks.get(block.id as never);
    if (!ref) return;
    const empty = ref.type === "paragraph" && ref.text === "";
    if (empty) editor.selection.set(ref.pos + 1);
    else {
      const isItem = ref.type === "listItem" || ref.type === "taskItem";
      const input = isItem
        ? { type: ref.type, content: [{ type: "paragraph" }] }
        : { type: "paragraph" };
      const created = editor.blocks.insert(input as never, { after: ref.id as never });
      const next = created[0] ? editor.blocks.get(created[0]) : null;
      if (!next) return;
      editor.selection.set(next.pos + 1);
    }
    editor.focus();
    editor.commands.insertText("/"); // opens the slash menu exactly as typing would
  };

  const startDrag = (e: React.PointerEvent<HTMLButtonElement>): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    const block = hovering.current?.pressed(e);
    if (!block) return;
    const host = portalHost(root()).element;
    const wasOpen = menuOpen; // this very press closes the menu: letting go must not open it again
    let dragged = false;
    hovering.current?.pause(true);
    hovering.current?.put(block);
    session.current = startBlockDrag(e.nativeEvent, block.id, {
      icons,
      editor,
      host,
      rtl,
      announce,
      onClick: () => {
        if (wasOpen) {
          closeBlockMenu();
          editor.focus();
          return;
        }
        editor.blocks.select((chosenBlocks(editor, block.id)?.ids ?? []) as never); // several stay selected
        openBlockMenu(block.id); // the handle stays with its menu, pressed
      },
      onStart: () => {
        closeBlockMenu();
        dragged = true;
        setLifted(true);
      },
      onEnd: () => {
        session.current = null;
        setLifted(false);
        if (dragged) hovering.current?.put(null);
        hovering.current?.pause(false);
      },
    });
  };
  const root = (): HTMLElement => rootRef.current ?? document.body;

  return (
    <Overlay
      open={!lifted}
      anchor={anchor}
      className={["satrain-handle", classNames?.handle].filter(Boolean).join(" ")}
      placement={rtl ? "right" : "left"}
      offset={gapOf(hover.type, hover.slim)}
      padding={HANDLE_EDGE}
      withinScroller
      dir={rtl ? "rtl" : "ltr"}
    >
      <div ref={rowRef} className="satrain-handle-row" {...(hover.slim ? { "data-slim": "" } : {})}>
        {hover.fit === "row" ? (
          <IconButton
            icon="plus"
            label={t.t("handle.add")}
            onMouseDown={(e) => e.preventDefault()}
            onClick={addBelow}
            tabIndex={-1}
          />
        ) : null}
        <IconButton
          icon="grip"
          label={t.t("handle.drag")}
          className="satrain-grip"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onPointerDown={startDrag}
          tabIndex={-1}
        />
      </div>
    </Overlay>
  );
}
