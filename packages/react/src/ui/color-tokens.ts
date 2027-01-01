import type { SatrainEditor } from "@satrain/core";
import type { ColorChoices } from "../context/ui.ts";

/**
 * Color tokens offered by the color pickers (`default` = no color). `brown` is a warm gray that says little beside the
 * gray: old documents keep it, new ones are not offered it.
 */
export const COLOR_TOKENS = [
  "default",
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "sky",
  "blue",
  "indigo",
  "purple",
  "magenta",
  "pink",
] as const;

/** The colors for words: no yellow, which nobody can read on white (made dark enough to read, it is a brown). */
export const TEXT_COLORS: readonly string[] = COLOR_TOKENS.filter((c) => c !== "yellow");

/** One color of a menu: `default`, a name or a hex value, and the name to show. */
export interface OfferedColor {
  readonly value: string;
  readonly label: string;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The colors a menu offers: the built-in ones, then the host's (`ui.colors`). One that is no longer offered still shows
 * while it is the current one.
 */
export function offeredColors(
  editor: SatrainEditor,
  own: ColorChoices | undefined,
  current: string,
  names: readonly string[] = COLOR_TOKENS,
): readonly OfferedColor[] {
  const gone: readonly string[] = own?.remove ?? [];
  const built = names.filter((c) => !gone.includes(c));
  const tokens = current.startsWith("#") || built.includes(current) ? built : [...built, current];
  return [
    ...tokens.map((c) => ({ value: c, label: editor.t.tx(`color.${c}`) })),
    ...(own?.add ?? [])
      .filter((c) => HEX.test(c.value))
      .map((c) => ({ value: c.value.toLowerCase(), label: c.label })),
  ];
}

/** A chosen color as the background of a block or a cell: `red-bg`, a hex value as it is, nothing for `default`. */
export const backgroundOf = (value: string): string | null =>
  value === "default" ? null : value.startsWith("#") ? value : `${value}-bg`;
