import type { SatrainEditor } from "@satrain/core";
import { type CSSProperties, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { caretChain, selectedBlock } from "../blocks/caret-block.ts";
import { type DragSession, startBlockDrag } from "../blocks/drag-engine.ts";
import { useEditorContext } from "../context/editor-context.tsx";
import { clearCaretAbove, roomLeft } from "../geometry/clear-above.ts";
import { pickHandleTarget } from "../geometry/handle-anchor.ts";
import { rectOf } from "../geometry/rect.ts";
import { afterPan, scrollsUnderKeyboard, useBlockSize, useViewport } from "../geometry/viewport.ts";
import { useWholeItems } from "../geometry/whole-items.ts";
import { useActiveState, useEditorState } from "../hooks/use-editor-state.ts";
import { useOverlayHost } from "../hooks/use-overlay-host.ts";
import { usePhone } from "../hooks/use-phone.ts";
import { DockContext, type Docked } from "./dock-context.ts";
import { IconsContext } from "./icon.tsx";
import { KeyboardFloor } from "./keyboard-floor.tsx";
import { leave, useLeaving } from "./leave.ts";
import { linkAt, pressLink } from "./link-at.ts";
import { mobileContext } from "./mobile-context.ts";
import { InsertButton } from "./mobile-insert.tsx";
import { ItemRow, type Run, SELECTION, TableItems, TEXT, WholeItems } from "./mobile-items.tsx";
import { IconButton } from "./primitives.tsx";
import { useAfterTap } from "./use-after-tap.ts";
import { useStillKeyboard } from "./use-still-keyboard.ts";
import { useTapCaret } from "./use-tap-caret.ts";

/** The air around the floating bar (also in mobile.css). */
const BAR_GAP = 8;
/** Less than this (px) is left of the page (a phone on its side with its keyboard open): the line comes first, not the bar. */
const BAR_ROOM = 112;

/** Props of {@link MobileToolbar}. */
export interface MobileToolbarProps {
  /** Show even without a coarse pointer (demos, tests, desktop webviews). */
  readonly force?: boolean;
  /** Carry the block handle (tap: the block menu, drag: move the block). `<Editor>` sets it when it has block controls. */
  readonly blocks?: boolean;
}

/**
 * Touch toolbar that floats above the on-screen keyboard. It follows `visualViewport` (iOS keeps the layout viewport full
 * height under the keyboard; Android resizes it: both end up directly above the keyboard), keeps the caret clear of
 * itself, and never takes focus from the editor (so the keyboard stays up). Its menus open as sheets.
 */
export function MobileToolbar({
  force = false,
  blocks = false,
}: MobileToolbarProps): React.JSX.Element | null {
  const { editor, rootRef, openLink, dir, classNames, blockMenu } = useEditorContext();
  const win = rootRef.current?.ownerDocument.defaultView ?? null;
  const viewport = useViewport(win);
  const state = useActiveState();
  const sel = useEditorState(editor, (e) => ({
    focused: e.isFocused,
    editable: e.isEditable,
    onLink: linkAt(e) !== null,
    context: mobileContext(e, { empty: e.selection.range().blank }),
  }));
  /** What opened from the toolbar has the focus: the toolbar it hangs from stays, out of sight under a sheet. */
  const [over, setOver] = useState<Docked | null>(null);
  const closing = useRef(0);
  const onSheet = useCallback((now: Docked | null): void => {
    cancelAnimationFrame(closing.current);
    if (now) setOver(now);
    // The text has the focus again a moment after the sheet is gone: the bar must not leave in between.
    else closing.current = requestAnimationFrame(() => setOver(null));
  }, []);
  useEffect(() => () => cancelAnimationFrame(closing.current), []);
  const phone = usePhone();
  const onBusy = useCallback(
    (now: boolean): void => onSheet(now ? (phone ? "sheet" : "panel") : null),
    [onSheet, phone],
  );
  // The menu of a block is a sheet too, though the toolbar does not hold it.
  const menuOpen = blockMenu !== null;
  useEffect(() => {
    if (!menuOpen) return;
    onBusy(true);
    return () => onBusy(false);
  }, [menuOpen, onBusy]);
  const room = viewport.height > 0 ? viewport.height >= BAR_ROOM : force;
  const wanted = room && sel.editable && (sel.focused || over !== null);
  const open = useAfterTap(wanted, editor, rootRef.current);
  const host = useOverlayHost(open);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const attach = useLeaving<HTMLDivElement>(
    (bar) => (bar.hasAttribute("data-away") ? null : leave(bar)),
    setEl,
  );
  useTapCaret(editor, rootRef.current);
  useStillKeyboard(editor, rootRef.current);
  const height = useBlockSize(el);
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  useWholeItems(row, sel.context);
  useEffect(() => {
    if (!open || !editor.isMounted || !win || height === 0) return;
    const bar = height + BAR_GAP * 2;
    const covered = bar + viewport.keyboardInset;
    editor.setScrollMargin({ top: 5, bottom: covered });
    // The end of the document must be able to scroll above the toolbar: reserve its space below the content.
    const root = rootRef.current;
    const room = scrollsUnderKeyboard(win) ? bar : covered;
    root?.style.setProperty("--satrain-scroll-pad-end", `${roomLeft(root, room)}px`);
    return () => {
      editor.setScrollMargin({ top: 5, bottom: 5 });
      root?.style.removeProperty("--satrain-scroll-pad-end");
    };
  }, [open, editor, rootRef, win, height, viewport.keyboardInset]);
  // The keyboard has come up, or the bar with it: the line being written stays in sight above them.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height of the visible part stands for the keyboard
  useEffect(() => {
    if (sel.context === "whole") return;
    if (!sel.focused || !el || height === 0 || viewport.scale !== 1 || !win) return;
    if (!scrollsUnderKeyboard(win)) {
      editor.tiptap.commands.scrollIntoView();
      return;
    }
    // Safari moves the page for the keyboard by itself, by a distance it has already worked out: the rest of the way
    // follows when it is done, or the two would add up.
    return afterPan(win, () => clearCaretAbove(editor.tiptap.view, el));
  }, [editor, sel.focused, sel.context === "whole", el, height, win, viewport.height]);
  // A long press marks words before the keyboard has moved the page, and they end up under the bar.
  const marked = sel.focused && sel.context === "selection";
  useEffect(() => {
    if (!marked || !el || !win) return;
    return afterPan(win, () => clearCaretAbove(editor.tiptap.view, el));
  }, [editor, marked, el, win]);
  if (!open || !host) return null;

  const run: Run = (fn) => ({
    // The editor keeps focus (and the keyboard stays up) while a control is pressed.
    onMouseDown: (e) => e.preventDefault(),
    onClick: fn,
  });
  const style = { "--satrain-keyboard-inset": `${viewport.keyboardInset}px` } as CSSProperties; // as-ok: CSS custom property carrier
  const root = rootRef.current;
  const bar = createPortal(
    <DockContext.Provider value={onSheet}>
      <div
        ref={attach}
        className={["satrain-mobile-toolbar", classNames?.mobileToolbar].filter(Boolean).join(" ")}
        role="toolbar"
        aria-label={editor.t.t("mobile.toolbar")}
        data-context={sel.context}
        data-ready=""
        data-keyboard={viewport.keyboard ? "" : undefined}
        data-away={over === "sheet" ? "" : undefined}
        dir={dir}
        style={style}
      >
        <div ref={setRow} className="satrain-mobile-scroll">
          {blocks && sel.context !== "table" ? <InsertButton /> : null}
          {blocks ? <BlockGrip dock={el} host={host} /> : null}
          {sel.onLink ? (
            <IconButton
              icon="external-link"
              label={editor.t.t("link.open")}
              {...run(() => pressLink(editor))}
            />
          ) : null}
          {sel.context === "table" ? (
            <TableItems editor={editor} state={state} run={run} />
          ) : sel.context === "whole" ? (
            <WholeItems editor={editor} run={run} onBusy={onBusy} />
          ) : (
            <ItemRow
              items={sel.context === "selection" ? SELECTION : TEXT}
              editor={editor}
              state={state}
              openLink={openLink}
              run={run}
            />
          )}
        </div>
        <IconButton
          // With a picture selected there is no keyboard to hide.
          icon={sel.context === "whole" ? "check" : "keyboard-hide"}
          className="satrain-mobile-hide"
          label={editor.t.t(sel.context === "whole" ? "common.close" : "mobile.hideKeyboard")}
          {...run(() => editor.blur())}
        />
      </div>
    </DockContext.Provider>,
    host,
  );
  return (
    <>
      {bar}
      {viewport.keyboard && root && win && scrollsUnderKeyboard(win) ? (
        <KeyboardFloor root={root} />
      ) : null}
    </>
  );
}

/** Id of the block a person means by "this block" at the caret: the item, the quote or the whole table around it. */
function handleBlockId(editor: SatrainEditor): string | null {
  return selectedBlock(editor) ?? pickHandleTarget(caretChain(editor))?.id ?? null;
}

/**
 * The block handle's place on touch: a narrow page has no margin for it, and beside the text it would lie on the words
 * (EC-HND-03). It stands for the block the caret is in.
 */
function BlockGrip({
  dock,
  host,
}: {
  readonly dock: HTMLElement | null;
  readonly host: HTMLElement;
}): React.JSX.Element {
  const { editor, dir, announce, openBlockMenu, blockMenu } = useEditorContext();
  const icons = useContext(IconsContext);
  const session = useRef<DragSession | null>(null);
  useEffect(() => () => session.current?.cancel("unmount"), []);
  /** Where the caret was when the menu opened: its block is marked meanwhile. */
  const caret = useRef<{ from: number; to: number; doc: object; marked: string } | null>(null);
  const place = (): string => {
    const { from, to } = editor.selection.range();
    return `${from}-${to}`;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the closing of the menu counts
  useEffect(() => {
    const at = caret.current;
    if (blockMenu || !at) return;
    caret.current = null;
    // Nothing was done to the text: the person goes on writing where they were.
    if (at.doc === editor.tiptap.state.doc && at.marked === place())
      editor.selection.set(at.from, at.to);
  }, [blockMenu, editor]);
  const open = (id: string): void => {
    const { from, to } = editor.selection.range();
    editor.blocks.select(id as never);
    caret.current = { from, to, doc: editor.tiptap.state.doc, marked: place() };
    openBlockMenu(id);
  };
  return (
    <IconButton
      icon="grip"
      label={editor.t.t("handle.drag")}
      className="satrain-grip"
      aria-haspopup="menu"
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        const id = handleBlockId(editor);
        if (e.button !== 0 || !id) return;
        session.current = startBlockDrag(e.nativeEvent, id, {
          icons,
          editor,
          host,
          rtl: dir === "rtl",
          announce,
          onClick: () => open(id),
          onEnd: () => {
            session.current = null;
          },
          floor: () => (dock ? rectOf(dock).top : Number.POSITIVE_INFINITY),
        });
      }}
      // A pointer press is handled above; this is the press of a keyboard or a screen reader.
      onClick={(e) => {
        const id = e.detail === 0 ? handleBlockId(editor) : null;
        if (id) open(id);
      }}
    />
  );
}
