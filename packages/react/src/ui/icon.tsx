import {
  type ComponentType,
  type Context,
  createContext,
  type SVGProps,
  useContext,
  useEffect,
  useState,
} from "react";
import { FIRST_ICONS } from "./first-icons.ts";
import type { MORE_ICONS } from "./more-icons.ts";

export { FIRST_ICONS } from "./first-icons.ts";

/** Name of a built-in icon. */
export type IconName = keyof typeof FIRST_ICONS | keyof typeof MORE_ICONS;

/**
 * An icon of your own: a component of any icon set that takes the usual SVG props, or the `d` of a stroked path on a grid
 * of 24. After a `|` comes the part that is filled: `"M4 6h16|M4 12h2v2H4z"`.
 *
 * @since 0.1.0
 */
export type IconSource = string | ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Your own icons in place of the built-in ones, by name. `ai-…` are the actions of the AI menu (`ai-rewrite`), `field-…`
 * the kinds of database fields (`field-date`).
 *
 * @example
 * import { Trash2 } from "lucide-react";
 *
 * <Editor icons={{ trash: Trash2, plus: "M12 5v14M5 12h14" }} />
 * @since 0.1.0
 */
export type EditorIcons = {
  readonly [K in IconName | `ai-${string}` | `field-${string}`]?: IconSource;
};

/** The host's icons (`<Editor icons>`); give them to parts used outside an editor with its `Provider`. */
export const IconsContext: Context<EditorIcons | undefined> = createContext<
  EditorIcons | undefined
>(undefined);

/** Props of {@link Icon}. */
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  readonly name: IconName;
  /** Flip horizontally in RTL (arrows, undo/redo, indent). */
  readonly mirror?: boolean;
}

/** Props of {@link Drawing}. */
export interface DrawingProps extends Omit<IconProps, "name"> {
  readonly name: IconName | `ai-${string}` | `field-${string}`;
  /** What to draw when the host has none of this name (see {@link IconSource}). */
  readonly path: string | undefined;
}

/**
 * An icon with a drawing of its own that a host can replace by its name.
 *
 * @example
 * <Drawing name="ai-poem" path="M4 6h16M4 12h10" />
 * @since 0.1.0
 */
export function Drawing({
  name,
  path,
  mirror,
  className,
  ...rest
}: DrawingProps): React.JSX.Element {
  const own = useContext(IconsContext)?.[name];
  const props = {
    className: ["satrain-icon", className].filter(Boolean).join(" "),
    "aria-hidden": true,
    focusable: false,
    ...(mirror ? { "data-mirror": "" } : {}),
    ...rest,
  } as const;
  if (own && typeof own !== "string") {
    const Own = own;
    return <Own {...props} />;
  }
  const [lines, filled] = (own ?? path ?? "").split("|");
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: a decoration, hidden from assistive technology by `props`
    <svg viewBox="0 0 24 24" {...props}>
      {lines || !filled ? <path d={lines} /> : null}
      {filled ? <path d={filled} fill="currentColor" fillRule="evenodd" stroke="none" /> : null}
    </svg>
  );
}

// module-state-ok: code that has arrived, the same for every editor
let more: typeof MORE_ICONS | undefined;
/** The drawings of menus and panels are here. */
export const addIcons = (paths: typeof MORE_ICONS): void => {
  more = paths;
};

/** Decorative SVG icon: `Icon` of the package, without the drawings nobody has asked for yet. */
export function Icon({ name, ...rest }: IconProps): React.JSX.Element {
  const [, arrived] = useState(false);
  const path =
    FIRST_ICONS[name as keyof typeof FIRST_ICONS] ?? more?.[name as keyof typeof MORE_ICONS]; // as-ok: the other set has it
  useEffect(() => {
    // Only a host's own button asks for one of them before the first menu or panel is there.
    if (path === undefined)
      import("../i18n/more.ts").then(
        (m) => {
          addIcons(m.MORE_ICONS);
          arrived(true);
        },
        () => undefined,
      );
  }, [path]);
  return <Drawing name={name} path={path} {...rest} />;
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * The same icon as an element, for the few parts that are drawn without React (the copy at the pointer while a block is
 * dragged). `null` for a host's component: only React can draw that.
 *
 * @internal
 */
export function iconElement(
  doc: Document,
  name: IconName,
  icons: EditorIcons | undefined,
): Element | null {
  const own = icons?.[name];
  const path =
    own ?? FIRST_ICONS[name as keyof typeof FIRST_ICONS] ?? more?.[name as keyof typeof MORE_ICONS]; // as-ok: the other set has it
  if (typeof path !== "string") return null;
  const svg = doc.createElementNS(SVG, "svg");
  svg.setAttribute("class", "satrain-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  for (const [i, d] of path.split("|").entries()) {
    if (!d) continue;
    const part = svg.appendChild(doc.createElementNS(SVG, "path"));
    part.setAttribute("d", d);
    if (i > 0) {
      part.setAttribute("fill", "currentColor");
      part.setAttribute("fill-rule", "evenodd");
      part.setAttribute("stroke", "none");
    }
  }
  return svg;
}
