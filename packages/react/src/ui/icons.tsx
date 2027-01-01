import {
  addIcons,
  FIRST_ICONS,
  type IconName,
  type IconProps,
  Icon as KnownIcon,
} from "./icon.tsx";
import { MORE_ICONS } from "./more-icons.ts";

export {
  Drawing,
  type DrawingProps,
  type EditorIcons,
  type IconName,
  type IconProps,
  type IconSource,
  IconsContext,
} from "./icon.tsx";

// Who imports the icon by name draws any of them, in the first render and on a server too.
addIcons(MORE_ICONS);

/** The built-in icons (Enliven Icons, line): paths on a grid of 24, in the form {@link IconSource} describes. */
export const ICON_PATHS: Readonly<Record<IconName, string>> = { ...FIRST_ICONS, ...MORE_ICONS };

/**
 * Decorative SVG icon (always `aria-hidden`; give the parent button an accessible name).
 * @example
 * ```tsx
 * import { Icon } from "@satrain/react";
 *
 * export const Bold = () => <Icon name="bold" />;
 * ```
 */
export function Icon(props: IconProps): React.JSX.Element {
  return <KnownIcon {...props} />;
}
