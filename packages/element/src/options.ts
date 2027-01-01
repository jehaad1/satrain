import type { EditorOptions, NestedDocumentStore, PresetName, SatrainEditor } from "@satrain/core";
import type { DatabaseBlocksProps } from "@satrain/database";
import type {
  EditorClassNames,
  EditorIcons,
  EditorProps,
  EditorUI,
  FindShortcutPolicy,
  FontSources,
  MentionDirectories,
  NumeralSystem,
  ThemeName,
  ToolbarCustomItem,
  ToolbarToken,
} from "@satrain/react";

/** Something of yours to show inside the editor: a DOM node, or a function that makes one for this editor. */
export type NodeSlot = Node | ((editor: SatrainEditor) => Node);

/** Places for your own nodes inside the editor's frame, in reading order. */
export interface NodeSlots {
  /** Above everything, the toolbar included. */
  readonly header?: NodeSlot;
  /** Between the toolbar and the text. */
  readonly beforeContent?: NodeSlot;
  /** Right under the text. */
  readonly afterContent?: NodeSlot;
  /** Under everything. */
  readonly footer?: NodeSlot;
}

/** Options that describe how the editor looks and behaves around the text. They can change at any time. */
export interface AppearanceOptions {
  /** `light`, `dark`, or `system` (default: the system). */
  readonly theme?: ThemeName;
  /** The fixed toolbar: `false` hides it, a list of items replaces it. */
  readonly toolbar?: boolean | readonly (ToolbarToken | Omit<ToolbarCustomItem, "glyph">)[];
  /** The toolbar on selected text. Default: on. */
  readonly bubble?: boolean;
  /** Block handle and `/` menu. Default: on for presets with blocks. */
  readonly blocks?: boolean;
  /** Word and character counts under the text. Default: off. */
  readonly statusBar?: boolean;
  /** Touch toolbar above the on-screen keyboard. `"auto"` (default): on for a finger. */
  readonly mobileToolbar?: boolean | "auto";
  /** Command palette and list of shortcuts. */
  readonly palette?: boolean;
  /** The editor's own short messages (an upload refused, a paste trimmed). Default: on. */
  readonly notices?: boolean;
  /** `box` (default) draws a border, `none` leaves it out. */
  readonly frame?: "box" | "none";
  /** Widest line of text. */
  readonly width?: "narrow" | "default" | "wide" | "full";
  /** Class names for the root element. */
  readonly className?: string;
  /** Class names for the parts. */
  readonly classNames?: EditorClassNames;
  /** Your own icons by name: the `d` of a path on a grid of 24, the filled part after a `|`. */
  readonly icons?: EditorIcons;
  /** `reduce` turns motion off even when the device does not ask for it. */
  readonly motion?: "auto" | "reduce";
  /** A repeating label over the document. */
  readonly watermark?: string;
  /** When the watermark shows. Default: `readonly`. */
  readonly watermarkWhen?: "readonly" | "always";
  /** What `Mod-f` does inside the editor. */
  readonly findShortcut?: FindShortcutPolicy;
  /** Digits of numbered lists. */
  readonly numerals?: NumeralSystem;
  /** People and pages behind the `@` menu. */
  readonly mentions?: MentionDirectories;
  /** Fonts for the ids you allowed in `features.fontFamily.families`. */
  readonly fonts?: FontSources;
  /** Where the documents of nested blocks live. */
  readonly nestedStore?: NestedDocumentStore;
  /** Add rows to the menus, take rows away, change their order. */
  readonly ui?: EditorUI;
  /** Your own nodes inside the frame. */
  readonly slots?: NodeSlots;
  /**
   * Databases are on and kept inside the document. Name your own store here, or what a click on a row opens; `false`
   * leaves them out of the `/` menu.
   */
  readonly databases?: false | DatabaseBlocksProps;
}

/** Everything {@link mountEditor} takes. All of it is optional. */
export interface MountOptions
  extends AppearanceOptions,
    Omit<EditorOptions, "element" | "preset" | "syncAttach"> {
  /** Which features are on to begin with. Default: `blocks`. */
  readonly preset?: PresetName;
  /** Draw inside a shadow root, for a page whose own styles use `!important` on everything. Default: off. */
  readonly shadow?: boolean;
  /** `false`: you load the stylesheet yourself. Default: the editor brings its own. */
  readonly styles?: boolean;
  /** The editor is on the page and can take the focus. Runs again when an option made a new editor. */
  readonly onMount?: (editor: SatrainEditor) => void;
}

/** Options that follow their value without a new editor (everything else is read when the editor is made). */
// module-state-ok: immutable lookup, never mutated
export const LIVE: ReadonlySet<string> = new Set<keyof MountOptions>([
  "theme",
  "locale",
  "toolbar",
  "bubble",
  "blocks",
  "statusBar",
  "mobileToolbar",
  "palette",
  "notices",
  "frame",
  "width",
  "className",
  "classNames",
  "icons",
  "motion",
  "watermark",
  "watermarkWhen",
  "findShortcut",
  "numerals",
  "mentions",
  "fonts",
  "nestedStore",
  "ui",
  "slots",
  "databases",
  "mode",
  "content",
  "contentType",
  "onMount",
  "onChange",
  "onReady",
  "onEvent",
  "onError",
  "onLoadIssues",
]);

/** The part of the options that `<Editor>` draws with (the slots are wrapped by the caller). */
export function appearanceOf(options: MountOptions): Partial<EditorProps> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options))
    if (LIVE.has(key) && value !== undefined && !NOT_DRAWN.has(key)) out[key] = value;
  return out as Partial<EditorProps>; // as-ok: the keys are the ones `AppearanceOptions` shares with `EditorProps`
}

// module-state-ok: immutable lookup, never mutated
const NOT_DRAWN: ReadonlySet<string> = new Set([
  "slots",
  "databases",
  "mode",
  "content",
  "contentType",
  "onMount",
  "onChange",
  "onReady",
  "onEvent",
  "onError",
  "onLoadIssues",
]);
