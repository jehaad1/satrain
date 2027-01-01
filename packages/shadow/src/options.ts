import type { AppearanceOptions, MountOptions } from "@satrain/element/mount";
import { type EditorRef, type Live, value } from "./shared.ts";

type Key = keyof AppearanceOptions | "locale" | "mode";

/** Options of the full editor. Appearance, mode and language follow signals. */
export type EditorProps = Omit<MountOptions, Key | "content"> & {
  readonly [K in Key]?: Live<MountOptions[K]>;
} & {
  readonly editor?: EditorRef;
  /** Initial document. A signal is read once. Use editor.setContent() for later changes. */
  readonly content?: Live<MountOptions["content"]>;
};

// Only the options mountEditor can change without replacing the engine.
// module-state-ok: immutable lookup, never mutated
const live: ReadonlySet<string> = new Set<Key>([
  "theme",
  "locale",
  "mode",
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
]);

/** Snapshot construction options once, even if the import is still in flight. */
export function initial(
  props: EditorProps,
  bind?: (key: Key, read: () => unknown) => void,
): MountOptions {
  const options: Record<string, unknown> = {};
  for (const name of Object.keys(props)) {
    if (name === "editor") continue;
    const key = name as keyof MountOptions; // as-ok: all props except editor are mount options
    if (key === "content") options["content"] = value(props.content);
    else if (live.has(key)) {
      const prop = key as Key; // as-ok: membership in the live options above
      const read = () => value(props[prop]);
      if (bind) bind(prop, read);
      else options[key] = read();
    } else options[key] = props[key];
  }
  return options;
}
