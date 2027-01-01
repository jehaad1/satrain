import type { SatrainEditor } from "@satrain/core";
import {
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { currentBlockId } from "../blocks/caret-block.ts";
import {
  mirrorHostEnvironment,
  type PortalHost,
  raisePortalHost,
  resolvePortalHost,
} from "../geometry/portal-host.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { useLaterMessages } from "../i18n/later-messages.ts";
import { LinkPopoverGate, TipsGate } from "../lazy/gates.tsx";
import { type EditorIcons, IconsContext } from "../ui/icon.tsx";
import { type EditorMemory, pressedAfter } from "../ui/press.ts";
import { useUiShortcut } from "../ui/ui-shortcuts.ts";
import { useAddedUI } from "./added-ui.ts";
import { EditorContext, type EditorContextValue, type ThemeName } from "./editor-context.tsx";
import { usePressFocus } from "./press-focus.ts";
import { type EditorClassNames, type EditorComponents, type EditorUI, withOwn } from "./ui.ts";
import { useThemeAtOnce } from "./use-theme-at-once.ts";

/**
 * What `Mod-f` does inside the editor (see `Editor`'s `findShortcut`).
 *
 * @example
 * <Editor findShortcut="both" />
 * @since 0.1.0
 */
export type FindShortcutPolicy = "override" | "native" | "both";

/**
 * Digits used by ordered-list markers: `"latn"` (default) or `"arab"` (Arabic-Indic ٠١٢…). Display only; the stored text
 * is never rewritten.
 */
export type NumeralSystem = "latn" | "arab";

/** Props of {@link EditorProvider}. */
export interface EditorProviderProps
  extends Omit<HTMLAttributes<HTMLDivElement>, "dir" | "children"> {
  readonly editor: SatrainEditor;
  /** `system` follows `prefers-color-scheme`. */
  readonly theme?: ThemeName;
  /** Override the direction (default: the editor's locale/`dir` option). */
  readonly dir?: "ltr" | "rtl";
  /** `Mod-f` inside the editor: our find bar only (default), the browser's only, or both. */
  readonly findShortcut?: FindShortcutPolicy;
  /** Digits of ordered-list markers (default `"latn"`). */
  readonly numerals?: NumeralSystem;
  /** Rows the host adds to, or takes from, the menus. */
  readonly ui?: EditorUI | undefined;
  /** The host's class names for the parts. */
  readonly classNames?: EditorClassNames | undefined;
  /** The host's icons in place of the built-in ones. */
  readonly icons?: EditorIcons | undefined;
  /** The host's own link card (the other parts are given to {@link Editor}). */
  readonly components?: Pick<EditorComponents, "LinkPopover"> | undefined;
  readonly children?: ReactNode;
}

/**
 * Root of every Satrain UI: carries theme and direction (`.satrain-root`), resolves the overlay host and owns the link
 * popover (opened by `Mod-k` or any UI part through `openLink()`).
 * @example
 * ```tsx
 * import { EditorContent, EditorProvider, Toolbar, useCreateEditor } from "@satrain/react";
 *
 * export function Composed() {
 *   const editor = useCreateEditor({ preset: "article" });
 *   return (
 *     <EditorProvider editor={editor} theme="system">
 *       <Toolbar />
 *       <EditorContent editor={editor} />
 *     </EditorProvider>
 *   );
 * }
 * ```
 */
export function EditorProvider({
  editor,
  theme = "system",
  dir,
  findShortcut = "override",
  numerals = "latn",
  ui: ownUI,
  classNames,
  icons,
  components,
  className,
  children,
  onKeyDownCapture,
  onMouseDown,
  onClickCapture,
  ...rest
}: EditorProviderProps): React.JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null);
  const press = usePressFocus({
    ...(onMouseDown ? { onMouseDown } : {}),
    ...(onClickCapture ? { onClickCapture } : {}),
  });
  const [memory] = useState<EditorMemory>(() => ({ pressed: null, drafts: new Map() }));
  useEffect(() => {
    const doc = rootRef.current?.ownerDocument;
    const onPress = (e: Event): void => {
      memory.pressed = pressedAfter(e, memory.pressed);
    };
    doc?.addEventListener("pointerdown", onPress, true);
    doc?.addEventListener("keydown", onPress, true);
    return () => {
      doc?.removeEventListener("pointerdown", onPress, true);
      doc?.removeEventListener("keydown", onPress, true);
    };
  }, [memory]);
  const { LinkPopover } = withOwn({ LinkPopover: LinkPopoverGate }, components);
  const hostRef = useRef<PortalHost | null>(null);
  const around = useContext(IconsContext); // an editor inside another one has the same
  const [ui, addUI] = useAddedUI(ownUI);
  const [linkOpen, setLinkOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [blockMenu, setBlockMenu] = useState<EditorContextValue["blockMenu"]>(null);
  const [message, setMessage] = useState("");
  const announceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const effectiveDir = dir ?? editor.dir;
  // Every number the editor writes (find counts, plural messages) uses the host's digits, like the list markers. Set
  // during render, before children read it; idempotent, so a repeated render changes nothing.
  const t = useEditorState(editor, (e) => e.t, Object.is); // another one when the language changes (EC-LOC-05)
  t.setDigits(numerals);
  const messages = useLaterMessages(t);

  const portalHost = useCallback(
    (root: HTMLElement): PortalHost => {
      if (!hostRef.current?.element.isConnected) hostRef.current = resolvePortalHost(root);
      const el = hostRef.current.element;
      el.setAttribute("dir", effectiveDir);
      mirrorHostEnvironment(root, el);
      raisePortalHost(hostRef.current, root);
      if (theme === "system") el.removeAttribute("data-satrain-theme");
      else el.setAttribute("data-satrain-theme", theme);
      return hostRef.current;
    },
    [effectiveDir, theme],
  );
  useThemeAtOnce(rootRef, theme);
  // The words an empty caption shows (drawn by CSS, never part of the document). Every block inherits them, so they are
  // said before the first frame: later, they had the browser style a long page once more.
  const caption = t.t("media.caption");
  useEffect(() => {
    rootRef.current?.style.setProperty("--satrain-caption-label", JSON.stringify(caption));
  }, [caption]);
  // The root's inline environment (safe area, motion) can change after the host exists (rotation): keep it in sync.
  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current?.element;
    if (root && host) mirrorHostEnvironment(root, host);
  });
  useEffect(
    () => () => {
      hostRef.current?.element.remove();
      hostRef.current = null;
    },
    [],
  );

  const hasLink = editor.features.has("link");
  const openLink = useCallback(() => {
    if (hasLink && editor.isEditable) setLinkOpen(true);
  }, [editor, hasLink]);
  const announce = useCallback((text: string) => {
    // Clear first so repeating the same message is announced again.
    setMessage("");
    clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(() => setMessage(text), 30);
  }, []);
  useEffect(() => () => clearTimeout(announceTimer.current), []);
  // Switching to a non-editing mode closes popovers that edit (EC-MOD-01); the selection is untouched.
  const editable = useEditorState(editor, (e) => e.isEditable, Object.is);
  useEffect(() => {
    if (editable) return;
    setLinkOpen(false);
    setBlockMenu(null);
  }, [editable]);
  // Commands that want their outcome spoken (keyboard block moves…) raise `announce`; nothing is shown.
  useEffect(() => editor.on("announce", (e) => announce(e.message)), [editor, announce]);
  const openFind = useCallback(() => setFindOpen(true), []);
  const closeFind = useCallback(() => {
    setFindOpen(false);
    editor.search.clear();
  }, [editor]);
  const openBlockMenu = useCallback(
    (id: string) => {
      const anchor = rootRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      if (anchor && editor.isEditable) setBlockMenu({ id, anchor });
    },
    [editor],
  );
  const closeBlockMenu = useCallback(() => setBlockMenu(null), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `messages` and `t` draw the parts again when more words are here or the language changes
  const value = useMemo<EditorContextValue>(
    () => ({
      editor,
      theme,
      dir: effectiveDir,
      rootRef,
      portalHost,
      openLink,
      linkOpen,
      announce,
      findOpen,
      openFind,
      closeFind,
      blockMenu,
      openBlockMenu,
      closeBlockMenu,
      memory,
      ui,
      addUI,
      classNames,
    }),
    [
      memory,
      editor,
      theme,
      effectiveDir,
      portalHost,
      openLink,
      linkOpen,
      announce,
      findOpen,
      openFind,
      closeFind,
      blockMenu,
      openBlockMenu,
      closeBlockMenu,
      ui,
      addUI,
      classNames,
      messages,
      t,
    ],
  );

  const isFind = useUiShortcut(
    editor,
    "ui.find",
    editor.search.available ? "Mod-f" : null,
    "Find and replace",
  );
  const isBlockMenu = useUiShortcut(editor, "ui.blockMenu", "Mod-/", "Block menu");
  const isLink = useUiShortcut(editor, "ui.link", hasLink ? "Mod-k" : null, "Add or edit a link");
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    onKeyDownCapture?.(e);
    if (e.defaultPrevented) return;
    if (!editor.isFocused) return;
    if (editor.search.available && findShortcut !== "native" && isFind(e.nativeEvent)) {
      if (findShortcut === "override") e.preventDefault();
      openFind();
    } else if (editor.isEditable && isBlockMenu(e.nativeEvent)) {
      const id = currentBlockId(editor);
      if (id) {
        e.preventDefault();
        openBlockMenu(id);
      }
    } else if (hasLink && isLink(e.nativeEvent)) {
      e.preventDefault();
      openLink();
    }
  };

  return (
    <IconsContext.Provider value={icons ?? around}>
      <EditorContext.Provider value={value}>
        <div
          ref={rootRef}
          className={["satrain-root", classNames?.root, className].filter(Boolean).join(" ")}
          dir={effectiveDir}
          {...(theme === "system" ? {} : { "data-satrain-theme": theme })}
          {...(numerals === "arab" ? { "data-satrain-numerals": "arab" } : {})}
          onKeyDownCapture={onKeyDown}
          {...press}
          {...rest}
        >
          {children}
          <TipsGate />
          {hasLink ? <LinkPopover open={linkOpen} onClose={() => setLinkOpen(false)} /> : null}
          <div className="satrain-sr-only" role="status" aria-live="polite">
            {message}
          </div>
        </div>
      </EditorContext.Provider>
    </IconsContext.Provider>
  );
}
