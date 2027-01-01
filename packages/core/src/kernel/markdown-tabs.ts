import { readFences } from "./markdown-fences.ts";

/** A sign from the private part of Unicode that this text does not have. */
function unusedIn(text: string): string {
  let code = 0xe009;
  while (text.includes(String.fromCharCode(code))) code++;
  return String.fromCharCode(code);
}

/**
 * The library writes four spaces for each tab in the lines of a list item before it looks at what they are. In code a
 * tab is a letter like any other: a Makefile does not work without it. So the tabs of code in items are hidden from it.
 * The text keeps its length. `null`: there is nothing to hide.
 */
export function hideTabs(text: string): { readonly text: string; readonly sign: string } | null {
  if (!text.includes("\t") || !/`{3}|~{3}/.test(text)) return null;
  const sign = unusedIn(text);
  const read = readFences();
  const hidden = text.split("\n").map((line) => {
    const is = read(line);
    // At the edge of the page code is in no item.
    if (is.kind !== "code" || !is.isInItem) return line;
    return line.slice(0, is.from) + line.slice(is.from).replaceAll("\t", sign);
  });
  return { text: hidden.join("\n"), sign };
}

/** Put the tabs back, in everything the parser made of the text. */
export function showTabs<T>(value: T, sign: string): T {
  if (typeof value === "string") return value.replaceAll(sign, "\t") as T; // as-ok: a string stays one
  if (typeof value !== "object" || value === null) return value;
  for (const [key, inner] of Object.entries(value)) {
    const shown: unknown = showTabs(inner, sign);
    if (shown !== inner) Object.assign(value, { [key]: shown });
  }
  return value;
}
