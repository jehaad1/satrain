const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Up to this luminance white letters have a contrast of 4.5 or more. */
const WHITE_READS = 1.05 / 4.5 - 0.05;

/**
 * A person's color, ready for a style, and the text color on it: white wherever it can be read well (WCAG contrast of
 * 4.5), so that the names of several people look alike, black on what is lighter. `null` for anything
 * but a hex color: the value comes from somebody else's browser.
 * @example
 * ```ts
 * import { presenceColors } from "@satrain/core";
 *
 * presenceColors("#1971c2"); // { color: "#1971c2", ink: "#ffffff" }
 * ```
 */
export function presenceColors(
  color: string,
): { readonly color: string; readonly ink: "#000000" | "#ffffff" } | null {
  if (!COLOR.test(color)) return null;
  const hex = color.length === 4 ? color.replace(/[0-9a-f]/gi, "$&$&") : color;
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return { color, ink: 0.2126 * r + 0.7152 * g + 0.0722 * b > WHITE_READS ? "#000000" : "#ffffff" };
}
