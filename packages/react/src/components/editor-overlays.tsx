import type { NestedDocumentStore, PresetName, SatrainEditor } from "@satrain/core";
import { BlockThreadsGate } from "../comments/block-threads-lazy.tsx";
import { CommentComposerPopoverGate } from "../comments/comment-popover-lazy.tsx";
import { ThreadPopoverGate } from "../comments/thread-popover-lazy.tsx";
import { type EditorComponents, withOwn } from "../context/ui.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { DueChipClicks } from "../inline/due-chip-clicks.tsx";
import type { NestedFrames } from "../islands/islands.tsx";
import { IslandsGate } from "../islands/islands-lazy.tsx";
import { BlockToolsGate } from "../lazy/block-tools-gate.tsx";
import {
  BlockHandleGate,
  BlockMenuGate,
  BubbleToolbarGate,
  ColumnResizeGate,
  CommandPaletteGate,
  InlineMenuGate,
  MediaControlsGate,
  MobileToolbarGate,
  ShortcutsDialogGate,
  SlashMenuGate,
  TableControlsGate,
  TableResizeGate,
  UrlPasteMenuGate,
  UrlPromptGate,
} from "../lazy/gates.tsx";
import { Notices } from "../notices/notices.tsx";
import { TableGripsGate } from "../tables/table-grips-lazy.tsx";

// module-state-ok: immutable lookup, never mutated
const MEDIA: readonly string[] = ["image", "video", "audio", "file"];

/** The editor's own floating parts, each of which a host can replace. */
// module-state-ok: immutable lookup, never mutated
const BUILT_IN = {
  CommandPalette: CommandPaletteGate,
  ShortcutsDialog: ShortcutsDialogGate,
  BubbleToolbar: BubbleToolbarGate,
  MobileToolbar: MobileToolbarGate,
  TableControls: TableControlsGate,
  MediaControls: MediaControlsGate,
  SlashMenu: SlashMenuGate,
  BlockHandle: BlockHandleGate,
  BlockMenu: BlockMenuGate,
  BlockTools: BlockToolsGate,
  ColumnLine: ColumnResizeGate,
  TableGrips: TableGripsGate,
  InlineMenu: InlineMenuGate,
  UrlPasteMenu: UrlPasteMenuGate,
  UrlPrompt: UrlPromptGate,
  CommentPopover: CommentComposerPopoverGate,
  ThreadPopover: ThreadPopoverGate,
  BlockThreads: BlockThreadsGate,
  Notices,
};

/** Props of the floating parts around the editing surface. */
export interface EditorOverlaysProps {
  readonly editor: SatrainEditor;
  readonly preset: PresetName;
  readonly bubble: boolean;
  /** A fixed toolbar is on the page: the selection toolbar keeps to the few things wanted at the words. */
  readonly fixedToolbar: boolean;
  readonly mobile: boolean;
  /** The main pointer is a finger. */
  readonly coarse: boolean;
  readonly mobileForced: boolean;
  readonly palette: boolean;
  /** Show the editor's own notice toasts (`false`: the host shows them). */
  readonly notices: boolean;
  readonly blocks: boolean;
  /** The editor component itself, for nested editors (passed in to avoid an import cycle). */
  readonly islandChild: (props: never) => React.JSX.Element;
  readonly nestedStore: NestedDocumentStore | undefined;
  readonly nestedFrames: NestedFrames | undefined;
  readonly nestedMaxLive: number | undefined;
  /** The host's own parts. */
  readonly components?: EditorComponents | undefined;
}

/** Everything `<Editor>` floats over the surface (menus, popovers, toolbars, dialogs), each only when its feature exists. */
export function EditorOverlays({
  editor,
  preset,
  bubble,
  fixedToolbar,
  mobile,
  coarse,
  mobileForced,
  palette,
  notices,
  blocks,
  islandChild,
  nestedStore,
  nestedFrames,
  nestedMaxLive,
  components,
}: EditorOverlaysProps): React.JSX.Element {
  const commentOnly = useEditorState(editor, (e) => e.mode === "commentOnly", Object.is);
  const has = (id: string): boolean => editor.features.has(id);
  const {
    CommandPalette,
    ShortcutsDialog,
    BubbleToolbar,
    MobileToolbar,
    TableControls,
    MediaControls,
    SlashMenu,
    BlockHandle,
    BlockMenu,
    ...Part
  } = withOwn(BUILT_IN, components);
  return (
    <>
      {has("island") || editor.islands.blocks().size > 0 ? (
        <IslandsGate
          Child={islandChild as never}
          store={nestedStore}
          frames={nestedFrames}
          maxLive={nestedMaxLive}
        />
      ) : null}
      {notices ? <Part.Notices /> : null}
      {has("mention") || has("date") || has("emoji") || has("noteLink") ? (
        <Part.InlineMenu />
      ) : null}
      {has("codeBlock") || has("callout") ? <Part.BlockTools /> : null}
      {has("due") ? <DueChipClicks /> : null}
      {editor.comments.store ? (
        <>
          <Part.CommentPopover />
          <Part.ThreadPopover />
          <Part.BlockThreads />
        </>
      ) : null}
      {palette ? (
        <>
          <CommandPalette />
          <ShortcutsDialog />
        </>
      ) : null}
      {/* The docked bar has the same for a selection, and the phone puts its own menu where this one would be. */}
      {bubble && (!mobile || commentOnly) && preset !== "none" ? (
        <BubbleToolbar touch={coarse} brief={!blocks || fixedToolbar} />
      ) : null}
      {mobile && !commentOnly && preset !== "none" ? (
        <MobileToolbar force={mobileForced} blocks={blocks} />
      ) : null}
      {has("table") ? (
        <>
          <TableResizeGate />
          {/* On touch the docked toolbar has the table's commands: never the same ones twice. */}
          {mobile && preset !== "none" ? null : <TableControls />}
          <Part.TableGrips />
        </>
      ) : null}
      {has("columns") ? <Part.ColumnLine /> : null}
      {has("embed") || has("bookmark") ? (
        <>
          <Part.UrlPasteMenu />
          <Part.UrlPrompt />
        </>
      ) : null}
      {MEDIA.some(has) ? <MediaControls docked={mobile && preset !== "none"} /> : null}
      {blocks ? (
        <>
          <SlashMenu />
          <BlockHandle />
          <BlockMenu />
        </>
      ) : null}
    </>
  );
}
