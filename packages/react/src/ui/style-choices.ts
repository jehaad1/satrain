import type { ActiveState, SatrainEditor } from "@satrain/core";
import { useState } from "react";
import type { ColorChoices } from "../context/ui.ts";
import type { FontSources } from "../fonts/fonts.tsx";
import { COLOR_TOKENS, offeredColors, TEXT_COLORS } from "./color-tokens.ts";
import { backgroundHexOf, lowContrast, textHexOf } from "./contrast.ts";
import type { MenuEntry, MenuItemSpec } from "./menu.tsx";

/** What a color goes on. */
export type ColorKind = "text" | "highlight";

const RECENT_KEYS = {
  text: "satrain:recent-colors",
  highlight: "satrain:recent-highlights",
} as const;
const RECENT_MAX = 7;
const HEX = /^#[0-9a-f]{6}$/i;

/** The custom colors the person used last (per browser, newest first); storage failures just mean "none". */
function readRecent(kind: ColorKind): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(RECENT_KEYS[kind]) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string" && HEX.test(v)).slice(0, RECENT_MAX)
      : [];
  } catch {
    return [];
  }
}

/** Remember a custom color (EC-MRK-05): moves to the front, keeps one line of them. */
export function useRecentColors(
  kind: ColorKind,
): readonly [readonly string[], (hex: string) => void, () => void] {
  const [recent, setRecent] = useState<readonly string[]>(() => readRecent(kind));
  const remember = (hex: string): void => {
    if (!HEX.test(hex)) return;
    const next = [hex.toLowerCase(), ...recent.filter((c) => c !== hex.toLowerCase())].slice(
      0,
      RECENT_MAX,
    );
    setRecent(next);
    try {
      window.localStorage.setItem(RECENT_KEYS[kind], JSON.stringify(next));
    } catch {
      // private mode / quota: the list lives for this session only
    }
  };
  return [recent, remember, () => setRecent(readRecent(kind))];
}

/** The color at the selection: a token, a hex value, or `default`. */
export function currentColor(editor: SatrainEditor, state: ActiveState, kind: ColorKind): string {
  if (kind === "text") return state.textStyle.color ?? "default";
  if (!state.marks.includes("highlight")) return "default";
  return String(editor.tiptap.getAttributes("highlight")["color"] ?? "yellow");
}

/** A CSS color for a token or a hex value. */
export const cssOf = (value: string, kind: ColorKind): string =>
  value.startsWith("#") ? value : `var(--satrain-${value}-${kind === "text" ? "fg" : "mark"})`;

const ROUND = COLOR_TOKENS.filter((c) => c !== "default" && c !== "gray");

/** Every color there is, in the strength of the swatches beside it: the way to a color of one's own. */
const anyColor = (kind: ColorKind): string =>
  `conic-gradient(from 210deg, ${[...ROUND, "red"].map((c) => cssOf(c, kind)).join(", ")})`;

/** Rows of the color list for one kind, the last swatch being `custom`; every id is prefixed with `prefix`. */
export function colorEntries(
  editor: SatrainEditor,
  kind: ColorKind,
  options: {
    readonly current: string;
    readonly recent: readonly string[];
    readonly root: Element | null;
    /** The name of the swatch that opens the system's picker. */
    readonly custom: string;
    readonly prefix?: string;
    /** The host's own (`ui.colors`). */
    readonly own?: ColorChoices | undefined;
  },
): readonly MenuEntry[] {
  const { current, recent, root, custom, prefix = "", own } = options;
  const t = editor.t;
  const text = kind === "text";
  const label = t.t(text ? "mark.textColor" : "mark.highlightColor");
  // What a custom color has to stand out from: the page behind a text color, the text on a highlight.
  const against = root ? (text ? backgroundHexOf : textHexOf)(root) : null;
  const look = text ? ("letter" as const) : ("fill" as const);
  const offered = offeredColors(editor, own, current, text ? TEXT_COLORS : COLOR_TOKENS);
  const named = offered.some((c) => c.value === current);
  return [
    {
      kind: "swatches",
      id: `${prefix}g-color`,
      label,
      look,
      swatches: [
        ...offered.map(({ value: c, label: name }) => ({
          id: `${prefix}${c}`,
          label: name,
          css: c === "default" ? "" : cssOf(c, kind),
          // A highlight is shown as it looks: its own ink on it.
          ...(text || c === "default" || c.startsWith("#")
            ? {}
            : { ink: "var(--satrain-mark-ink)" }),
          checked: c === current,
        })),
        {
          id: `${prefix}custom`,
          label: custom,
          css: anyColor(kind),
          checked: !named,
        },
      ],
    },
    ...(recent.length > 0
      ? [
          {
            kind: "swatches" as const,
            id: `${prefix}g-recent`,
            label: t.t("style.recent"),
            look,
            swatches: recent.map((hex) => {
              const warn = against !== null && lowContrast(hex, against);
              return {
                id: `${prefix}${hex}`,
                label: warn
                  ? t.t(text ? "style.lowContrast" : "style.lowContrastText", { color: hex })
                  : hex,
                css: hex,
                checked: hex === current.toLowerCase(),
                ...(warn ? { warn } : {}),
              };
            }),
          },
        ]
      : []),
  ];
}

/** Put a color on the selection (`default` takes it away). */
export function applyColor(editor: SatrainEditor, kind: ColorKind, value: string): void {
  if (value === "default") {
    if (kind === "text") editor.commands.unsetTextColor();
    else editor.commands.unsetHighlight();
  } else if (kind === "text") editor.commands.setTextColor({ color: value });
  else editor.commands.setHighlight({ color: value });
}

/** Size tokens in menu order (smallest first); `""` is the default size. */
const SIZES = ["xs", "sm", "", "lg", "xl", "2xl", "3xl"] as const;

/** Is this size one a person typed (not one of the scale)? */
export const isCustomSize = (size: string): boolean =>
  size !== "" && !(SIZES as readonly string[]).includes(size);

/** The font sizes as rows; `default`, a token, `current` (a size set by hand) or `custom-size`. */
export function sizeEntries(editor: SatrainEditor, state: ActiveState): readonly MenuEntry[] {
  const t = editor.t;
  const current = state.textStyle.size ?? "";
  return [
    ...SIZES.map((size) => ({
      id: size || "default",
      label: size === "" ? t.t("style.default") : t.tx(`size.${size}`),
      checked: size === current,
    })),
    ...(isCustomSize(current) ? [{ id: "current", label: current, checked: true }] : []),
  ];
}

const FAMILIES = ["sans", "serif", "mono"] as const;

/** The name of a font family in the editor's language. */
export function familyName(editor: SatrainEditor, fonts: FontSources | null, id: string): string {
  return fonts?.[id]?.label ?? (editor.t.has(`font.${id}`) ? editor.t.tx(`font.${id}`) : id);
}

/** The font families as rows: `default`, the built-in ones, and the host's (`<Editor fonts>`). */
export function familyEntries(
  editor: SatrainEditor,
  state: ActiveState,
  fonts: FontSources | null,
  families: readonly string[] = FAMILIES,
): readonly MenuItemSpec[] {
  const current = state.textStyle.family ?? "";
  const all = [...families, ...Object.keys(fonts ?? {}).filter((id) => !families.includes(id))];
  return [
    { id: "default", label: editor.t.t("style.default"), checked: current === "" },
    ...all.map((id) => ({
      id,
      label: familyName(editor, fonts, id),
      checked: id === current,
      font: id,
    })),
  ];
}
