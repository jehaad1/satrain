import type { Placement } from "@floating-ui/dom";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { createPositionService } from "../geometry/position-service.ts";
import { useActiveState, useEditorState } from "../hooks/use-editor-state.ts";
import { useBubbleParts } from "./bubble-parts.tsx";
import { Overlay } from "./overlay.tsx";
import type { BubbleItem } from "./toolbar-items.ts";
import { useUiShortcut } from "./ui-shortcuts.ts";

/** Everything a person does to words, in one bar: what they are, their style, their place, color, links, and the rest. */
const FULL: readonly BubbleItem[] = [
  "turnInto",
  "|",
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "|",
  "align",
  "colors",
  "link",
  "comment",
  "more",
];
/** The same bar in a narrow window; `more` holds the rest. */
const NARROW: readonly BubbleItem[] = [
  "turnInto",
  "|",
  "bold",
  "italic",
  "colors",
  "link",
  "comment",
  "more",
];
/** In a small editor, or under a fixed toolbar. */
const BRIEF: readonly BubbleItem[] = [
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
  "comment",
];
/** What a finger wants at the words it has just selected; the docked toolbar carries the rest. */
const TOUCH: readonly BubbleItem[] = ["bold", "italic", "highlight", "link", "comment"];
const NARROW_PX = 560;
/** The key other editors use to bring the focus into theirs. */
const ENTER_BAR = "Alt-F10";

/**
 * A finger's selection has two round handles hanging under its ends, and the system's own menu (copy, paste) above it:
 * the bar goes under the handles, and where there is no room there, above that menu.
 */
const touchOffset = (placement: Placement): number => (placement.startsWith("top") ? 64 : 28);
/** A selection still being drawn out by its handles has no bar: it comes when the ends have rested this long. */
const REST_MS = 250;
/** The next press of a double or triple click comes within this time of the last one, and this near (px). */
const CLICK_MS = 500;
const CLICK_PX = 6;

/** Props of {@link BubbleToolbar}. */
export interface BubbleToolbarProps {
  /**
   * Its controls. Default: block type, bold, italic, underline, strike, code, alignment, color, link, comment (when
   * there are comments) and `more`; on touch bold, italic, highlight, link.
   */
  readonly items?: readonly BubbleItem[];
  /** Stand clear of a finger's selection handles and of the system's selection menu, with fewer controls. */
  readonly touch?: boolean;
  /** Only the styles and the link: for a small editor, or beside a fixed toolbar. */
  readonly brief?: boolean;
}

/** `true` once `key` has not changed for a moment (always, when `wait` is off). */
function useRested(key: string, wait: boolean): boolean {
  const [rested, setRested] = useState("");
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setRested(key), REST_MS);
    return () => clearTimeout(timer);
  }, [key, wait]);
  return !wait || rested === key;
}

/**
 * Is a mouse button held down in the text? A selection being drawn has no bar in its way. The first selection of a page
 * is what loads this code, so the press may be older than the code: then only the page still knows of it (`:active`).
 */
function useDrawing(touch: boolean): boolean {
  const { rootRef } = useEditorContext();
  const [drawing, setDrawing] = useState(!touch);
  useLayoutEffect(() => {
    const root = rootRef.current;
    setDrawing(!touch && root?.querySelector(".satrain-prose:active") != null);
    const win = root?.ownerDocument.defaultView;
    if (!root || !win) return;
    let last = { at: Number.NEGATIVE_INFINITY, x: 0, y: 0 };
    const far = (e: PointerEvent): boolean =>
      Math.hypot(e.clientX - last.x, e.clientY - last.y) >= CLICK_PX;
    /** A bar that is there stays for the third press of a word that becomes its block, until that press is drawn out. */
    const drawnOut = (e: PointerEvent): void => {
      if (far(e)) start();
    };
    const start = (): void => {
      win.removeEventListener("pointermove", drawnOut, true);
      setDrawing(true);
    };
    const down = (e: PointerEvent): void => {
      const el = e.target as Element | null; // as-ok: a pointer event of an element's subtree
      if (e.button !== 0 || e.pointerType === "touch" || !el?.closest?.(".satrain-prose")) return;
      if (e.timeStamp - last.at < CLICK_MS && !far(e) && !e.shiftKey)
        win.addEventListener("pointermove", drawnOut, true);
      else start();
    };
    const up = (e: Event): void => {
      win.removeEventListener("pointermove", drawnOut, true);
      if (e instanceof PointerEvent && e.type === "pointerup")
        last = { at: e.timeStamp, x: e.clientX, y: e.clientY };
      setDrawing(false);
    };
    root.addEventListener("pointerdown", down, true);
    for (const name of ["pointerup", "pointercancel", "blur", "dragend"])
      win.addEventListener(name, up, true);
    return () => {
      win.removeEventListener("pointermove", drawnOut, true);
      root.removeEventListener("pointerdown", down, true);
      for (const name of ["pointerup", "pointercancel", "blur", "dragend"])
        win.removeEventListener(name, up, true);
    };
  }, [rootRef, touch]);
  return drawing;
}

function useNarrow(): boolean {
  const { rootRef } = useEditorContext();
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = rootRef.current?.ownerDocument.defaultView?.matchMedia?.(
      `(max-width: ${NARROW_PX}px)`,
    );
    if (!query) return;
    const update = (): void => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [rootRef]);
  return narrow;
}

/** The focus is in the bar or in a list it opened (React's events pass through portals): the bar stays. */
function useHeld(): readonly [boolean, { onFocus(): void; onBlur(): void }] {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    held,
    {
      onFocus: () => {
        clearTimeout(timer.current);
        setHeld(true);
      },
      // The focus may only be passing from a list back to its button.
      onBlur: () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setHeld(false), 0);
      },
    },
  ];
}

/** Is it the range the find bar left selected? It was found, not chosen: no bar comes to it until something else is. */
function useFound(key: string, open: boolean): boolean {
  const last = useRef({ open: false, key: "" });
  if (open || last.current.open) last.current = { open, key };
  else if (last.current.key !== key) last.current.key = "";
  return last.current.key === key;
}

/** Where the selection is, and whether it holds words worth a bar. */
function useWords(touch: boolean): { from: number; to: number; words: boolean; focused: boolean } {
  const { editor } = useEditorContext();
  return useEditorState(editor, (e) => {
    const range = e.selection.range();
    // A picked picture has its own tools in the same place, also when its caption holds words.
    // Whole blocks (picked, or just dropped) are not words being formatted: a bar over them only hides what is above.
    const blank =
      range.blank ||
      e.selection.media()?.nodeSelected === true ||
      e.tiptap.state.selection.toJSON().type === "satrainBlockRange";
    // A selection spanning only block boundaries has no text worth formatting.
    // A caret moves on every keystroke: expose positions only for a real range, or typing would re-render this
    // component per character (docs/internals/performance.md: zero React commits per typed character).
    return {
      from: blank ? 0 : range.from,
      to: blank ? 0 : range.to,
      focused: e.isFocused,
      words:
        !blank &&
        (e.isEditable || (e.mode === "commentOnly" && e.comments.canComment())) &&
        // Selected cells have a toolbar of their own, with the text styles in it: never two for one selection.
        !e.selection.table()?.cellSelection &&
        (!touch || e.selection.get().text.trim() !== ""),
    };
  });
}

/**
 * Selection toolbar over the middle of the selection, above its first line; flipped/shifted to stay on screen, away while
 * the selection is being drawn, and held open while a list of it or the link popover is in use. `Alt-F10` takes the
 * keyboard into it, the arrows go through it and `Esc` goes back to the words. With `touch` it hangs under the last line
 * instead.
 */
export function BubbleToolbar({
  touch = false,
  brief = false,
  items,
}: BubbleToolbarProps): React.JSX.Element | null {
  const { editor, linkOpen, findOpen, ui, classNames, rootRef, dir } = useEditorContext();
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const { blockType } = useActiveState();
  const { from, to, words, focused } = useWords(touch);
  const rested = useRested(`${from}-${to}`, touch);
  const drawing = useDrawing(touch);
  const found = useFound(`${from}-${to}`, findOpen);
  const narrow = useNarrow();
  const [held, hold] = useHeld();
  // The link popover stands clear of the bar. A bar that comes to an open popover would push it away: it stays out.
  const shown = useRef(false);
  const visible =
    words &&
    rested &&
    !drawing &&
    !found &&
    (linkOpen ? shown.current : focused || held) &&
    blockType !== "codeBlock";
  useEffect(() => {
    shown.current = visible;
  }, [visible]);
  const anchor = useMemo(
    () =>
      visible && editor.isMounted ? service.anchorFor(from, to, touch ? "union" : "over") : null,
    [visible, editor, service, from, to, touch],
  );
  const entersBar = useUiShortcut(editor, "ui.bubble", ENTER_BAR, "Go to the selection toolbar");
  const bar = useRef<HTMLDivElement>(null);
  const controls = (): HTMLButtonElement[] => [
    ...(bar.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
  ];
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !visible) return;
    const onKey = (e: KeyboardEvent): void => {
      if (!entersBar(e)) return;
      const first = bar.current?.querySelector<HTMLButtonElement>("button");
      if (!first) return;
      e.preventDefault();
      first.focus();
    };
    root.addEventListener("keydown", onKey);
    return () => root.removeEventListener("keydown", onKey);
  }, [rootRef, visible, entersBar]);
  const commentOnly = useEditorState(editor, (e) => e.mode === "commentOnly", Object.is);
  const list: readonly BubbleItem[] = commentOnly
    ? ["comment"]
    : (items ?? ui?.bubble?.items ?? (touch ? TOUCH : brief ? BRIEF : narrow ? NARROW : FULL));
  const added = commentOnly ? undefined : ui?.bubble?.add;
  const parts = useBubbleParts(added?.length ? [...added, "|", ...list] : list, narrow);
  if (parts.length === 0) return null;
  return (
    <Overlay
      open={visible}
      anchor={anchor}
      className={["satrain-bubble", classNames?.bubble].filter(Boolean).join(" ")}
      role="toolbar"
      label={editor.t.t("editor.label")}
      placement={touch ? "bottom" : "top"}
      offset={touch ? touchOffset : 8}
      hideAway
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the surface around it is the toolbar; this only passes keys and focus */}
      <div
        ref={bar}
        className="satrain-bubble__bar"
        {...hold}
        onKeyDown={(e) => {
          const all = controls();
          const at = all.indexOf(e.target as HTMLButtonElement); // as-ok: compared by identity only
          if (at < 0) return;
          const step =
            e.key === (dir === "rtl" ? "ArrowLeft" : "ArrowRight")
              ? 1
              : e.key === (dir === "rtl" ? "ArrowRight" : "ArrowLeft")
                ? -1
                : 0;
          if (step !== 0) all[(at + step + all.length) % all.length]?.focus();
          else if (e.key === "Home") all[0]?.focus();
          else if (e.key === "End") all[all.length - 1]?.focus();
          else if (e.key === "Escape" || e.key === "Tab") editor.focus();
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        {parts}
      </div>
    </Overlay>
  );
}
