/** Package version marker (kept in sync by Changesets). */
export const VERSION: string = "0.1.0";

export {
  availableItems,
  BLOCK_ITEMS,
  type BlockGroup,
  type BlockItem,
  groupItems,
  labelOf,
} from "./blocks/catalog.ts";
export { filterItems } from "./blocks/catalog-search.ts";
export { type DragSession, startBlockDrag } from "./blocks/drag-engine.ts";
// Types of the components that differ per entry (the components themselves are exported by `index.ts` / `lean.ts`).
export type { ChatComposerProps } from "./chat/chat-composer.tsx";
export type { UseChatComposer, UseChatComposerOptions } from "./chat/use-chat-composer.ts";
export type { CommandPaletteProps } from "./commands/command-palette.tsx";
export {
  buildCommands,
  type CommandContext,
  type CommandGroup,
  type CommandItem,
  filterCommands,
} from "./commands/commands.ts";
export type { ShortcutsDialogProps } from "./commands/shortcuts-dialog.tsx";
export { BlockThreadsGate as BlockThreads } from "./comments/block-threads-lazy.tsx";
export {
  CommentComposer,
  type CommentComposerProps,
} from "./comments/comment-composer.tsx";
export { CommentComposerPopoverGate as CommentPopover } from "./comments/comment-popover-lazy.tsx";
export { CommentsButtonGate as CommentsButton } from "./comments/comments-button-lazy.tsx";
export { CommentsPanel, type CommentsPanelProps } from "./comments/comments-panel.tsx";
export { ThreadCard, type ThreadCardProps, type UserLookup } from "./comments/thread-card.tsx";
export { ThreadPopoverGate as ThreadPopover } from "./comments/thread-popover-lazy.tsx";
export { useAnchoredThreads, useThreads } from "./comments/use-comments.ts";
export type { ContentProps } from "./components/content.tsx";
export type { EditorProps } from "./components/editor.tsx";
export { EditorContent, type EditorContentProps } from "./components/editor-content.tsx";
export { ShadowRoot, type ShadowRootProps } from "./components/shadow-root.tsx";
export { useEditorUI } from "./context/added-ui.ts";
export { CatalogueContext, useCatalogue } from "./context/catalogue.ts";
export {
  EditorContext,
  type EditorContextValue,
  type ThemeName,
  useEditor,
  useEditorContext,
  useT,
} from "./context/editor-context.tsx";
export {
  EditorProvider,
  type EditorProviderProps,
  type FindShortcutPolicy,
  type NumeralSystem,
} from "./context/editor-provider.tsx";
export { ImportersContext, useImporters } from "./context/importers.ts";
export { LocalesContext, useLocales } from "./context/locales.ts";
export { ServicesContext, useServices } from "./context/services.ts";
export type {
  ColorChoices,
  EditorClassNames,
  EditorComponents,
  EditorSlot,
  EditorSlots,
  EditorUI,
  HostBlockAction,
  HostBlockItem,
} from "./context/ui.ts";
export type { FontSource, FontSources } from "./fonts/fonts.tsx";
export { FontsContext, useFonts } from "./fonts/fonts.tsx";
export { clearAboveSheet } from "./geometry/clear-above.ts";
export { durationOf } from "./geometry/flow-of.ts";
export { holdSelection } from "./geometry/hold-selection.ts";
export {
  type Anchored,
  type AnchoredOptions,
  activeElementOf,
  autoscrollStep,
  createPositionService,
  createViewportStore,
  eventPassesThrough,
  findOffendingAncestor,
  mirrorHostEnvironment,
  NO_VIEWPORT,
  offendingReason,
  type PortalHost,
  type PortalOptions,
  type PortalStrategy,
  type PositionService,
  readViewport,
  rectOf,
  resolvePortalHost,
  rootOf,
  scrollParent,
  useAnchored,
  useBlockSize,
  useViewport,
  type ViewLike,
  type ViewportRect,
  type ViewportState,
} from "./geometry/index.ts";
export { useCoarsePointer } from "./hooks/use-coarse-pointer.ts";
export { type DraftHandle, type UseDraftOptions, useDraft } from "./hooks/use-draft.ts";
export {
  shallowEqual,
  useActiveState,
  useEditorState,
  useFocused,
} from "./hooks/use-editor-state.ts";
export {
  browserConnectivity,
  type OutboxHandle,
  type UseOutboxOptions,
  useOutbox,
} from "./hooks/use-outbox.ts";
export type { UseScratchEditorOptions } from "./hooks/use-scratch-editor.ts";
export type {
  MentionDirectories,
  MentionDirectory,
  MentionRef,
  NoteLinkDirectory,
  NoteLinkRef,
} from "./inline/inline-menu.tsx";
export type {
  ChildEditor,
  ChildEditorProps,
  NestedFrame,
  NestedFrameProps,
  NestedFrames,
} from "./islands/islands.tsx";
// The public `Islands` is the lazy gate: the nested-editor layer is a separate chunk (see islands-lazy.tsx).
export { IslandsGate as Islands } from "./islands/islands-lazy.tsx";
export {
  type Reference,
  type ReferenceState,
  titleOf,
  useReferenceDocument,
} from "./islands/reference.ts";
export { BlockToolsGate as BlockTools } from "./lazy/block-tools-gate.tsx";
// Loaded on demand (code-split): the real components live in their own chunks, so `<Editor>` users do not pay for
// them up front. Same names and props as before.
export {
  BlockHandleGate as BlockHandle,
  BlockMenuGate as BlockMenu,
  BubbleToolbarGate as BubbleToolbar,
  ColumnResizeGate as ColumnLine,
  CommandPaletteGate as CommandPalette,
  FindBarGate as FindBar,
  InlineMenuGate as InlineMenu,
  MediaControlsGate as MediaControls,
  MobileToolbarGate as MobileToolbar,
  PeopleGate as People,
  ShortcutsDialogGate as ShortcutsDialog,
  SlashMenuGate as SlashMenu,
  SyncStatusIndicatorGate as SyncStatusIndicator,
  TableControlsGate as TableControls,
  TogetherGate as Together,
  UrlPasteMenuGate as UrlPasteMenu,
  UrlPromptGate as UrlPrompt,
} from "./lazy/gates.tsx";
export type { LazyEditorProps } from "./lazy/lazy-editor.tsx";
export { measureFile } from "./media/measure.ts";
export type { NestedEditorViewProps } from "./nested/nested-editor-view.tsx";
export type {
  NestedEditor,
  NestedEditorOptions,
  NestedExit,
  NestedLazy,
} from "./nested/use-nested-editor.ts";
export { Notices } from "./notices/notices.tsx";
export { TableGripsGate as TableGrips } from "./tables/table-grips-lazy.tsx";
export {
  type EdgeDrag,
  type EdgeDragOptions,
  MAX_ADD,
  useEdgeDrag,
} from "./tables/use-edge-drag.ts";
export { RecoveryBannerGate as RecoveryBanner, SafeModeBanner } from "./ui/banners.tsx";
export { BlockErrorBoundary, type BlockErrorBoundaryProps } from "./ui/block-error-boundary.tsx";
export type { BubbleToolbarProps } from "./ui/bubble-toolbar.tsx";
export { EditorErrorBoundary, type EditorErrorBoundaryProps } from "./ui/error-boundary.tsx";
export { HeadingMenu } from "./ui/heading-menu.tsx";
export {
  Drawing,
  type DrawingProps,
  type EditorIcons,
  ICON_PATHS,
  Icon,
  type IconName,
  type IconProps,
  type IconSource,
  IconsContext,
} from "./ui/icons.tsx";
export { LinkPopover, type LinkPopoverProps } from "./ui/link-popover.tsx";
export type { MenuEntry, MenuHeading, MenuSeparator, MenuSwatches } from "./ui/menu.tsx";
export { Menu, type MenuItemSpec, type MenuProps } from "./ui/menu.tsx";
export { type MobileContext, mobileContext } from "./ui/mobile-context.ts";
export type { MobileToolbarProps } from "./ui/mobile-toolbar.tsx";
export { Modal, type ModalProps } from "./ui/modal.tsx";
export { Overlay, type OverlayProps } from "./ui/overlay.tsx";
export { Popover } from "./ui/popover.tsx";
export {
  Button,
  type ButtonProps,
  IconButton,
  type IconButtonProps,
  Separator,
} from "./ui/primitives.tsx";
export { Sheet, type SheetProps } from "./ui/sheet.tsx";
export { formatShortcut, isApplePlatform, matchesShortcut } from "./ui/shortcut.ts";
export { countText, StatusBar, useCounts } from "./ui/status-bar.tsx";
export { usePeople, useSyncStatus } from "./ui/sync-status.tsx";
export type { PeopleProps, TogetherProps } from "./ui/together.tsx";
export { Toolbar, type ToolbarProps } from "./ui/toolbar.tsx";
export {
  type BubbleItem,
  defaultToolbar,
  TOOLBAR_ITEMS,
  type ToolbarCustomItem,
  type ToolbarItemId,
  type ToolbarItemSpec,
  type ToolbarToken,
} from "./ui/toolbar-items.ts";
export { Tooltip, type TooltipProps } from "./ui/tooltip.tsx";
export { pressedShortcut, shortcutHint, useUiShortcut } from "./ui/ui-shortcuts.ts";
export { useUnsyncedGuard } from "./ui/unsynced-guard.ts";
export { UploadTray } from "./ui/upload-tray.tsx";
export { Watermark, type WatermarkProps } from "./ui/watermark.tsx";
export { VersionHistory, type VersionHistoryProps } from "./versions/version-history.tsx";
