import type {
  EditorOptions,
  JSONObject,
  NestedDocumentStore,
  PresetName,
  SatrainEditor,
} from "@satrain/core";
import { type CSSProperties, type ReactNode, useContext, useMemo } from "react";
import { CommentsButtonGate } from "../comments/comments-button-lazy.tsx";
import { CatalogueContext, useCatalogue } from "../context/catalogue.ts";
import { DatabasesContext } from "../context/databases.ts";
import type { ThemeName } from "../context/editor-context.tsx";
import {
  EditorProvider,
  type FindShortcutPolicy,
  type NumeralSystem,
} from "../context/editor-provider.tsx";
import { MentionsContext } from "../context/mentions.ts";
import {
  type EditorClassNames,
  type EditorComponents,
  type EditorSlot,
  type EditorSlots,
  type EditorUI,
  withOwn,
} from "../context/ui.ts";
import { type FontSources, FontSourcesStyle, FontsContext } from "../fonts/fonts.tsx";
import { useCoarsePointer } from "../hooks/use-coarse-pointer.ts";
import { useContentWarning } from "../hooks/use-content-warning.ts";
import { useCreateEditor } from "../hooks/use-create-editor.ts";
import { useHydrating } from "../hooks/use-hydrating.ts";
import { useUnsavedUploadsGuard } from "../hooks/use-unsaved-uploads.ts";
import type { MentionDirectories } from "../inline/inline-menu.tsx";
import type { NestedFrames } from "../islands/islands.tsx";
import { FindBarGate, StatusBarGate, TogetherGate, UploadTrayGate } from "../lazy/gates.tsx";
import { ToolbarGate } from "../lazy/toolbar-gate.tsx";
import { measureFile } from "../media/measure.ts";
import { RecoveryBannerGate, SafeModeBanner } from "../ui/banners.tsx";
import { EditorErrorBoundary } from "../ui/error-boundary.tsx";
import type { EditorIcons } from "../ui/icon.tsx";
import type { ToolbarCustomItem, ToolbarToken } from "../ui/toolbar-items.ts";
import { useUnsyncedGuard } from "../ui/unsynced-guard.ts";
import { Watermark } from "../ui/watermark.tsx";
import { aheadOfTime } from "./ahead-of-time.tsx";
import { EditorBefore } from "./editor-before.tsx";
import { EditorContent } from "./editor-content.tsx";
import { EditorOverlays } from "./editor-overlays.tsx";
import { ShadowRoot } from "./shadow-root.tsx";

/** The parts inside the frame, each of which a host can replace. */
// module-state-ok: immutable lookup, never mutated
const BUILT_IN = {
  Toolbar: ToolbarGate,
  StatusBar: StatusBarGate,
  FindBar: FindBarGate,
  Together: TogetherGate,
  CommentsButton: CommentsButtonGate,
  UploadTray: UploadTrayGate,
};

/** Props of {@link Editor}. */
export interface EditorProps extends Omit<EditorOptions, "element" | "preset"> {
  /** Which features are on to begin with: `inline`, `mini`, `chat`, `comment`, `article`, `blocks` (default), `document` or `none`. */
  readonly preset?: PresetName;
  /** Use an existing instance instead of creating one (then editor options are ignored). */
  readonly editor?: SatrainEditor;
  /** Re-creates the editor when this changes (e.g. the document id). The content prop is read at creation only. */
  readonly documentKey?: string | number;
  /** `light`, `dark`, or `system` (default: the system). */
  readonly theme?: ThemeName;
  /**
   * The fixed toolbar over the text: `true` shows it, items make it yours, `false` hides it. Default: only for
   * `document`, and when `components` brings one. Everywhere else the page comes first, and selecting words brings a toolbar with everything in it.
   */
  readonly toolbar?: boolean | readonly (ToolbarToken | ToolbarCustomItem)[];
  /** Selection toolbar (default: on for every preset that has formatting marks except `none`). */
  readonly bubble?: boolean;
  /** Block handle (drag, add, block menu) and the `/` menu. Default: on for every preset that has block structure. */
  readonly blocks?: boolean;
  /** Word and character counts under the text. Default: off. */
  readonly statusBar?: boolean;
  /**
   * Touch toolbar docked above the keyboard. `"auto"` (default) = on for a coarse pointer, where it
   * also replaces the selection toolbar and the fixed toolbar; `true` forces it (demos, desktop webviews).
   */
  readonly mobileToolbar?: boolean | "auto";
  /** Command palette (`Mod-Alt-k`) and shortcuts dialog (`Mod-Alt-h`). Default: on for presets with a toolbar or blocks. */
  readonly palette?: boolean;
  /**
   * The editor's own toasts for its notices (an upload refused, a paste trimmed). `false` leaves them to the host,
   * which listens with `editor.on("notice", …)` and shows them in its own style. Default: `true`.
   */
  readonly notices?: boolean;
  /**
   * Server rendering: `"content"` (default) renders the document as static HTML on the server and during hydration
   * (readable before any JS, no layout shift) and swaps in the live editor right after; `"none"` renders an empty
   * surface. Client-only renders are unaffected.
   */
  readonly ssr?: "content" | "none";
  /**
   * Render inside an open shadow root with these stylesheets (CSS text or constructed sheets); the host page's CSS
   * cannot reach the editor. Overlays mount inside the same tree.
   */
  readonly shadow?: { readonly styles: readonly (string | CSSStyleSheet)[] };
  /**
   * A repeating label over the document (compliance slot): shown while the editor is read-only unless
   * `watermarkWhen="always"`. A label and deterrent, not access control.
   */
  readonly watermark?: string;
  /** When the watermark shows. Default: `readonly`. */
  readonly watermarkWhen?: "readonly" | "always";
  /**
   * What `Mod-f` does inside the editor: `"override"` (default) opens the editor's find bar and suppresses the browser's;
   * `"native"` leaves it to the browser (which cannot see closed toggles or other hidden content); `"both"` opens the bar
   * and lets the browser's find open too. Outside the editor the browser's find is never touched.
   */
  readonly findShortcut?: FindShortcutPolicy;
  /** Digits of ordered-list markers: `"arab"` shows ١. ٢. ٣. without rewriting the stored text. Default `"latn"`. */
  readonly numerals?: NumeralSystem;
  /** Directories behind the `@` menu (people / pages). Dates and emoji need none. */
  readonly mentions?: MentionDirectories;
  /**
   * `page` (default for `blocks`, `article` and `document`) is the text on its own background with nothing drawn around it; `box`
   * (default for the rest) draws a border; `none` leaves out the background too, for an editor that is part of your page.
   */
  readonly frame?: "page" | "box" | "none";
  /** Widest line of text. Default: `default`. */
  readonly width?: "narrow" | "default" | "wide" | "full";
  /** Class names for the root element. */
  readonly className?: string;
  /** Inline style of the root: for CSS custom-property carriers (`--satrain-safe-*`, tokens), not layout. */
  readonly style?: CSSProperties;
  /** `reduce` zeroes the motion tokens even when the platform does not report the preference (webviews). */
  readonly motion?: "auto" | "reduce";
  /** Your own parts inside the editor, such as `<AIAssistant>` or `<CommentsPanel>`; they can use the editor hooks. */
  readonly children?: ReactNode;
  /** Add rows to the menus, take rows away, change their order. */
  readonly ui?: EditorUI;
  /** Your own controls inside the frame: above the toolbar, around the text, at the foot. */
  readonly slots?: EditorSlots;
  /** Your own components in place of the editor's parts. */
  readonly components?: EditorComponents;
  /** Class names for the parts (Tailwind and friends). */
  readonly classNames?: EditorClassNames;
  /** Your own icons in place of the built-in ones, by name. */
  readonly icons?: EditorIcons;
  /**
   * Fonts for the ids you allowed in `features.fontFamily.families` (EC-MRK-11): each is registered with the
   * `FontFace` API (text shows in the `fallback` stack while the file loads), mapped to `[data-font="id"]` and listed
   * in the font menu. Without it a host id needs its own CSS.
   */
  readonly fonts?: FontSources;
  /**
   * Where the documents of reference-storage nested blocks (`defineNestedEditorBlock`) live. Without a store such
   * blocks show their "unavailable" placeholder.
   */
  readonly nestedStore?: NestedDocumentStore;
  /** Chrome around nested blocks, by block id (title bar, color, delete…). */
  readonly nestedFrames?: NestedFrames;
  /** Most lazy nested editors kept mounted at once (default 24); the least recently used idle ones turn static. */
  readonly nestedMaxLive?: number;
  /** Shortcut for `onChange={(change) => onJSON(change.getJSON())}`. */
  readonly onJSON?: (json: JSONObject) => void;
}

// module-state-ok: immutable lookup, never mutated
const BLOCK_PRESETS: ReadonlySet<string> = new Set(["article", "blocks", "document"]);

const slot = (content: EditorSlot | undefined, editor: SatrainEditor): ReactNode =>
  typeof content === "function" ? content(editor) : content;

/** What the styles need to know on the root: a page is set larger, and motion may be off. */
function rootMarks(preset: PresetName, motion: EditorProps["motion"]): Record<string, string> {
  return {
    ...(motion === "reduce" ? { "data-satrain-motion": "reduce" } : {}),
    ...(BLOCK_PRESETS.has(preset) ? { "data-satrain-scale": "page" } : {}),
  };
}

const frameOf = (preset: PresetName): "page" | "box" =>
  BLOCK_PRESETS.has(preset) ? "page" : "box";

function LiveEditor({
  editor: provided,
  documentKey,
  theme,
  toolbar,
  bubble = true,
  blocks,
  statusBar = false,
  mobileToolbar = "auto",
  palette,
  notices = true,
  ssr = "content",
  shadow,
  mentions,
  watermark,
  watermarkWhen = "readonly",
  findShortcut,
  numerals,
  frame,
  width = "default",
  className,
  style,
  motion = "auto",
  children,
  nestedStore,
  nestedFrames,
  nestedMaxLive,
  fonts,
  ui,
  slots,
  components,
  classNames,
  icons,
  preset = "blocks",
  ...options
}: EditorProps): React.JSX.Element {
  // Images get their pixel size measured before upload (placeholder aspect ratio) unless the host supplies its own.
  const uploads = { measure: measureFile, ...options.uploads };
  const deps = [documentKey, preset, provided];
  const editor = useCreateEditor({ ...options, uploads, preset }, deps, provided);
  useContentWarning(provided ? undefined : options.content, documentKey, options.logger);
  const inherited = useCatalogue();
  const catalogue = options.catalogue ?? inherited;
  useUnsavedUploadsGuard(editor);
  useUnsyncedGuard(editor);
  const hydrating = useHydrating();
  // Only while hydrating: a client-only render never pays for the extra serialization.
  const staticHtml = hydrating && ssr === "content" && !shadow ? editor.getHTML() : undefined;
  const coarse = useCoarsePointer(typeof window === "undefined" ? null : window);
  const mobile = mobileToolbar === true || (mobileToolbar === "auto" && coarse);
  // On touch the docked toolbar replaces the fixed one (unless the host asked for a toolbar explicitly). A host that
  // brings its own toolbar wants to see it.
  const showToolbar =
    toolbar ?? ((preset === "document" || components?.Toolbar != null) && !mobile);
  const showBlocks = blocks ?? BLOCK_PRESETS.has(preset);
  const Part = withOwn(BUILT_IN, components);
  const Databases = useContext(DatabasesContext);
  // An editor inside another one asks the same people, unless it has its own.
  const around = useContext(MentionsContext);
  const source = useMemo(
    () => (mentions || !around ? { host: editor, directories: mentions } : around),
    [editor, mentions, around],
  );
  const tree = (
    <EditorErrorBoundary
      labels={{ title: editor.t.t("error.title"), retry: editor.t.t("error.retry") }}
    >
      <EditorProvider
        editor={editor}
        {...(theme ? { theme } : {})}
        {...(findShortcut ? { findShortcut } : {})}
        {...(numerals ? { numerals } : {})}
        ui={ui}
        classNames={classNames}
        icons={icons}
        components={components}
        className={className}
        {...(style ? { style } : {})}
        {...rootMarks(preset, motion)}
      >
        <div
          className={["satrain-editor", classNames?.editor].filter(Boolean).join(" ")}
          data-preset={preset}
          data-frame={frame ?? frameOf(preset)}
          data-width={width === "default" ? undefined : width}
        >
          {slot(slots?.header, editor)}
          <SafeModeBanner />
          <RecoveryBannerGate />
          {showToolbar ? (
            <Part.Toolbar {...(typeof showToolbar === "object" ? { items: showToolbar } : {})} />
          ) : null}
          {editor.sync || editor.comments.store ? (
            <div
              className="satrain-together-row"
              data-sticky={showToolbar ? undefined : ""}
              // Without other people there is only the way to the comments: no room is kept for it.
              data-over={editor.sync ? undefined : ""}
            >
              <Part.CommentsButton />
              {editor.sync ? <Part.Together status={!statusBar} /> : null}
            </div>
          ) : null}
          <Part.FindBar />
          {fonts ? <FontSourcesStyle fonts={fonts} /> : null}
          {slot(slots?.beforeContent, editor)}
          <EditorContent editor={editor} staticHtml={staticHtml} />
          {slot(slots?.afterContent, editor)}
          {editor.uploads.enabled ? <Part.UploadTray /> : null}
          {statusBar ? <Part.StatusBar /> : null}
          {watermark ? <Watermark text={watermark} when={watermarkWhen} /> : null}
          {children}
          {slot(slots?.footer, editor)}
          {Databases && editor.features.has("database") ? <Databases /> : null}
        </div>
        <EditorOverlays
          editor={editor}
          preset={preset}
          bubble={bubble}
          fixedToolbar={showToolbar !== false}
          mobile={mobile}
          coarse={coarse}
          mobileForced={mobileToolbar === true}
          palette={palette ?? (showBlocks || showToolbar !== false)}
          notices={notices}
          blocks={showBlocks}
          islandChild={Editor}
          nestedStore={nestedStore}
          nestedFrames={nestedFrames}
          nestedMaxLive={nestedMaxLive}
          components={components}
        />
      </EditorProvider>
    </EditorErrorBoundary>
  );
  const withFonts = fonts ? (
    <FontsContext.Provider value={fonts}>{tree}</FontsContext.Provider>
  ) : (
    tree
  );
  const shown = <MentionsContext.Provider value={source}>{withFonts}</MentionsContext.Provider>;
  const root = shadow ? <ShadowRoot styles={shadow.styles}>{shown}</ShadowRoot> : shown;
  // Nested editors (islands) and anything else below inherit the catalogue.
  return catalogue ? (
    <CatalogueContext.Provider value={catalogue}>{root}</CatalogueContext.Provider>
  ) : (
    root
  );
}

/**
 * The batteries-included editor: provider, fixed toolbar, selection toolbar, content, status bar.
 * Compose the parts yourself (`EditorProvider`, `Toolbar`, `EditorContent`…) for anything else.
 */
export const Editor: (props: EditorProps) => React.JSX.Element = aheadOfTime(
  LiveEditor,
  EditorBefore,
);
