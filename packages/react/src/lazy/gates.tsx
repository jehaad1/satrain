import { type ComponentProps, type ComponentType, useEffect, useState } from "react";
import type { BlockHandle } from "../blocks/block-handle.tsx";
import type { CommandPalette } from "../commands/command-palette.tsx";
import type { ShortcutsDialog } from "../commands/shortcuts-dialog.tsx";
import { useEditorContext } from "../context/editor-context.tsx";
import type { HoverSeed } from "../geometry/hover-zone.ts";
import type { DuePopoverProps } from "../inline/due-popover.tsx";
import type { InlineMenu } from "../inline/inline-menu.tsx";
import type { BubbleToolbar } from "../ui/bubble-toolbar.tsx";
import { Icon, type IconName } from "../ui/icon.tsx";
import { keyMoves } from "../ui/key-moves.ts";
import type { LinkPopover } from "../ui/link-popover.tsx";
import type { MobileToolbar } from "../ui/mobile-toolbar.tsx";
import type { Tips } from "../ui/tips.tsx";
import type { PeopleProps, TogetherProps } from "../ui/together.tsx";
import { useUiShortcut } from "../ui/ui-shortcuts.ts";
import type { Asked, Paste, UrlPasteMenuProps } from "../ui/url-tools.tsx";
import { gate } from "./gate.tsx";
import type { Wants } from "./held-keys.tsx";

/**
 * Code-split gates for UI that appears only after a user action (menus, palettes, floating controls). Each one loads
 * its chunk the first time `<Editor>` renders it and shows nothing meanwhile: the editor owns the state they render
 * (`editor.trigger`, the block-menu context, selection), so a late mount misses nothing. The real components stay
 * exported from the package for custom UIs; only `<Editor>` itself goes through the gates, so a consumer who uses
 * `<Editor>` downloads the code on demand instead of up front.
 */

/** A dialog that opens with a shortcut of its own. */
const useDialogKeys = (id: string, chord: string, description: string): Wants => ({
  key: useUiShortcut(useEditorContext().editor, id, chord, description),
  focus: true,
});

/** A part the provider has opened: every key is for it. */
const allKeysWhen = (open: boolean): Wants => ({ key: () => open, focus: true });

const IN_A_MENU: readonly string[] = ["Enter", "Tab", "ArrowUp", "ArrowDown", "Escape"];
/** A menu that follows what is typed: the letters are its search and stay in the text, the rest is for the menu. */
const useTypedMenuKeys = (slash: boolean): Wants => {
  const { editor } = useEditorContext();
  return {
    key(e) {
      const typed = editor.trigger.current()?.trigger;
      return typed !== undefined && (typed === "/") === slash && IN_A_MENU.includes(e.key);
    },
  };
};

/** A toolbar control that is still loading looks like itself (same drawing, same size) and does nothing yet. */
const hold = (icon: IconName, list = false): React.JSX.Element => (
  <span
    className="satrain-btn"
    {...(list ? { "data-menu": "" } : { "data-icon-only": "" })}
    aria-hidden="true"
  >
    <Icon name={icon} />
    {list ? <Icon name="chevron-down" /> : null}
  </span>
);

/** The font family button before its code is here: the words it opens with, so nothing beside it moves. */
function HoldFamily(): React.JSX.Element {
  const { t } = useEditorContext().editor;
  return (
    <span className="satrain-btn" data-menu="" aria-hidden="true">
      <span>{t.t("style.default")}</span>
      <Icon name="chevron-down" />
    </span>
  );
}

/** Lazy gate of `BlockMenu` (loads its chunk on first render; nothing on the server). */
export const BlockMenuGate: ComponentType = gate(
  () => import("../blocks/block-menu.tsx").then((m) => m.BlockMenu),
  null,
  () => allKeysWhen(useEditorContext().blockMenu !== null),
);
/** Lazy gate of `SlashMenu` (loads its chunk on first render; nothing on the server). */
export const SlashMenuGate: ComponentType = gate(
  () => import("../blocks/slash-menu.tsx").then((m) => m.SlashMenu),
  null,
  () => useTypedMenuKeys(true),
);
/** Lazy gate of `CommandPalette` (loads its chunk on first render). */
export const CommandPaletteGate: ComponentType<ComponentProps<typeof CommandPalette>> = gate(
  () => import("../commands/command-palette.tsx").then((m) => m.CommandPalette),
  null,
  ({ shortcut = "Mod-Alt-k" }) => useDialogKeys("ui.palette", shortcut, "Command palette"),
);
/** Lazy gate of `ShortcutsDialog` (loads its chunk on first render). */
export const ShortcutsDialogGate: ComponentType<ComponentProps<typeof ShortcutsDialog>> = gate(
  () => import("../commands/shortcuts-dialog.tsx").then((m) => m.ShortcutsDialog),
  null,
  ({ shortcut = "Mod-Alt-h" }) => useDialogKeys("ui.shortcuts", shortcut, "Keyboard shortcuts"),
);
/** Lazy gate of `InlineMenu` (loads its chunk on first render; nothing on the server). */
export const InlineMenuGate: ComponentType<ComponentProps<typeof InlineMenu>> = gate(
  () => import("../inline/inline-menu.tsx").then((m) => m.InlineMenu),
  null,
  () => useTypedMenuKeys(false),
);
/** Lazy gate of `DuePopover` (a due chip's date popover; its chunk loads on the first click on a chip). */
export const DuePopoverGate: ComponentType<DuePopoverProps> = gate(() =>
  import("../inline/due-popover.tsx").then((m) => m.DuePopover),
);
/** Lazy gate of `UploadTray` (loads its chunk on first render; nothing on the server). */
export const UploadTrayGate: ComponentType = gate(() =>
  import("../ui/upload-tray.tsx").then((m) => m.UploadTray),
);
/** Lazy gate of `MediaControls` (loads its chunk on first render; nothing on the server). */
export const MediaControlsGate: ComponentType<{ readonly docked?: boolean }> = gate(() =>
  import("../ui/media-controls.tsx").then((m) => m.MediaControls),
);
/** Lazy gate of `TableControls` (loads its chunk on first render; nothing on the server). */
export const TableControlsGate: ComponentType = gate(() =>
  import("../ui/table-controls.tsx").then((m) => m.TableControls),
);
const UrlPasteMenuImpl = gate<UrlPasteMenuProps>(() =>
  import("../ui/url-tools.tsx").then((m) => m.UrlPasteMenu),
);
/**
 * Lazy gate of `UrlPasteMenu`. The menu is driven by the `urlPaste` *event*, which is gone if it fires before the menu
 * listens: until its code is here, and for a moment after that. So the gate listens from its first render and hands
 * every paste over, with the version of the page it belongs to.
 */
export function UrlPasteMenuGate(): React.JSX.Element {
  const { editor } = useEditorContext();
  const [last, setLast] = useState<Paste | null>(null);
  useEffect(
    () => editor.on("urlPaste", (e) => setLast({ ...e, version: editor.version })),
    [editor],
  );
  return <UrlPasteMenuImpl initial={last} />;
}
/** Lazy gate of the column resizer. Its first key and a pointer already resting on a border wait for it. */
export const TableResizeGate: ComponentType = gate(
  () => import("../geometry/table-resize-host.tsx").then((m) => m.TableResize),
  null,
  () => {
    const { editor } = useEditorContext();
    return {
      key: (e) => e.altKey && /^Arrow[LR]/.test(e.key) && editor.selection.table() !== null,
      pointer: true,
    };
  },
);
/** Lazy gate of the line between two columns; a pointer already resting there waits for it. */
export const ColumnResizeGate: ComponentType = gate(
  () => import("../geometry/column-resize-host.tsx").then((m) => m.ColumnResize),
  null,
  () => ({ key: () => false, pointer: true }),
);
const UrlPromptImpl = gate<{ readonly initial: Asked | null }>(
  () => import("../ui/url-tools.tsx").then((m) => m.UrlPrompt),
  null,
  ({ initial }) => allKeysWhen(initial !== null),
);
/** Lazy gate of `UrlPrompt`, which is driven by an event too: handed over, and what is typed meanwhile is for its field. */
export function UrlPromptGate(): React.JSX.Element {
  const { editor } = useEditorContext();
  const [last, setLast] = useState<Asked | null>(null);
  useEffect(() => editor.on("urlPrompt", (e) => setLast({ ...e })), [editor]);
  return <UrlPromptImpl initial={last} />;
}
/** Lazy gate of `FindBar` (loads its chunk on first render; nothing on the server). */
export const FindBarGate: ComponentType = gate(
  () => import("../find/find-bar.tsx").then((m) => m.FindBar),
  null,
  () => allKeysWhen(useEditorContext().findOpen),
);
/** Lazy gate of `MobileToolbar` (loads its chunk on first render; nothing on the server). */
export const MobileToolbarGate: ComponentType<ComponentProps<typeof MobileToolbar>> = gate(() =>
  import("../ui/mobile-toolbar.tsx").then((m) => m.MobileToolbar),
);
/** Lazy gate of `ColorMenu` (loads its chunk on first render; nothing on the server). */
export const ColorMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/text-style-menus.tsx").then((m) => m.ColorMenu),
  hold("text-color"),
);
/** Lazy gate of `HighlightMenu` (loads the text-style chunk on first render; nothing on the server). */
export const HighlightMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/text-style-menus.tsx").then((m) => m.HighlightMenu),
  hold("highlight"),
);
/** Lazy gate of `FontSizeMenu` (loads its chunk on first render; nothing on the server). */
export const FontSizeMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/text-style-menus.tsx").then((m) => m.FontSizeMenu),
  hold("font-size", true),
);
/** Lazy gate of `FontFamilyMenu` (loads its chunk on first render; nothing on the server). */
export const FontFamilyMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/text-style-menus.tsx").then((m) => m.FontFamilyMenu),
  <HoldFamily />,
);

/** Lazy gate of `TurnIntoMenu` (the kind of block), for a fixed toolbar that asks for it. */
export const TurnIntoMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/format-menus.tsx").then((m) => m.TurnIntoMenu),
  hold("paragraph", true),
);
/** Lazy gate of `AlignMenu`, for a fixed toolbar that asks for it. */
export const AlignMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/format-menus.tsx").then((m) => m.AlignMenu),
  hold("align-start"),
);
/** Lazy gate of `ColorsMenu` (words and highlight in one), for a fixed toolbar that asks for it. */
export const ColorsMenuGate: ComponentType<{ readonly tabIndex?: number }> = gate(
  () => import("../ui/format-menus.tsx").then((m) => m.ColorsMenu),
  hold("palette"),
);

const BlockHandleImpl = gate<ComponentProps<typeof BlockHandle>>(() =>
  import("../blocks/block-handle.tsx").then((m) => m.BlockHandle),
);
/**
 * Lazy gate of `BlockHandle` (drag handle and "+" in the margin; loads its chunk on first render). It remembers the
 * pointer while the chunk loads, so a hover that happened before the handle existed still shows it on arrival, unless
 * a key came after it: then the person is typing, and only a real move counts (Safari repeats the one of a still mouse).
 */
export function BlockHandleGate(): React.JSX.Element {
  const { rootRef } = useEditorContext();
  const [seed] = useState<HoverSeed>(() => ({ at: null, typed: false }));
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    if (!doc) return;
    const onMove = (e: PointerEvent): void => {
      const { clientX: x, clientY: y } = e;
      if (seed.typed && x === seed.at?.x && y === seed.at.y) return;
      seed.typed = false;
      seed.at = e.pointerType === "touch" ? null : { x, y };
    };
    const onKey = (): void => {
      seed.typed = true;
    };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("keydown", onKey, true);
    return () => {
      doc.removeEventListener("pointermove", onMove);
      doc.removeEventListener("keydown", onKey, true);
    };
  }, [rootRef, seed]);
  return <BlockHandleImpl seed={seed} />;
}
const TipsImpl = gate<ComponentProps<typeof Tips>>(() =>
  import("../ui/tips.tsx").then((m) => m.Tips),
);
/** Lazy gate of the tooltips: their code loads with the first control the pointer or the keyboard comes to. */
export function TipsGate(): React.JSX.Element | null {
  const { rootRef } = useEditorContext();
  const [first, setFirst] = useState<EventTarget | null>(null);
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    if (!doc) return;
    const keys = keyMoves(doc);
    const on = (e: Event): void => {
      const [target] = e.composedPath();
      if (!(target instanceof Element && target.closest("[data-tip]"))) return;
      // Not by finger or pen, and not for a focus that a press or a closing menu gave.
      if ("pointerType" in e ? /touch|pen/.test(`${e.pointerType}`) : !keys.led(target)) return;
      setFirst((was) => was ?? target);
    };
    // Pressed before the code was here: its name is not asked for any more (the document has none).
    const off = (): void => setFirst((was) => was && doc);
    doc.addEventListener("pointerover", on);
    doc.addEventListener("focusin", on);
    doc.addEventListener("pointerdown", off, true);
    return () => {
      keys.stop();
      doc.removeEventListener("pointerover", on);
      doc.removeEventListener("focusin", on);
      doc.removeEventListener("pointerdown", off, true);
    };
  }, [rootRef]);
  return first ? <TipsImpl first={first} /> : null;
}
/** Lazy gate of `Together` (people and sync state; loads its chunk only for an editor with `sync`). */
export const TogetherGate: ComponentType<TogetherProps> = gate(() =>
  import("../ui/together.tsx").then((m) => m.Together),
);
/** Lazy gate of `StatusBar`: an empty line of the same height keeps its place. */
export const StatusBarGate: ComponentType = gate(
  () => import("../ui/status-bar.tsx").then((m) => m.StatusBar),
  <div className="satrain-status" aria-hidden="true">
    {"\u00a0"}
  </div>,
);
/** Lazy gate of `People`. */
export const PeopleGate: ComponentType<PeopleProps> = gate(() =>
  import("../ui/together.tsx").then((m) => m.People),
);
/** Lazy gate of `SyncStatusIndicator`. */
export const SyncStatusIndicatorGate: ComponentType = gate(() =>
  import("../ui/together.tsx").then((m) => m.SyncStatusIndicator),
);
/** Lazy gate of `LinkPopover` (the address editor; loads its chunk after the editor mounts, not with its first paint). */
export const LinkPopoverGate: ComponentType<ComponentProps<typeof LinkPopover>> = gate(
  () => import("../ui/link-popover.tsx").then((m) => m.LinkPopover),
  null,
  ({ open }) => allKeysWhen(open),
);
/** Lazy gate of `BubbleToolbar` (the selection toolbar; loads its chunk on first render). */
export const BubbleToolbarGate: ComponentType<ComponentProps<typeof BubbleToolbar>> = gate(() =>
  import("../ui/bubble-toolbar.tsx").then((m) => m.BubbleToolbar),
);
