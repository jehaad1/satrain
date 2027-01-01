/** A `<` that a reader of Markdown would take for the beginning of a tag. */
const TAG_START = /<(?=[a-z/!?])/gi;

/** Words for a place where a backslash says nothing: they never begin a tag. */
export const wordsOnly = (text: string): string => text.replace(TAG_START, "&lt;");

/** A formula, where `<` stands often: a space after it changes nothing in what it means. */
export const formula = (latex: string): string => latex.replace(TAG_START, "< ");

/** A formula between two `$` on one line: a bare `$` in it would end it there, `\$` is the sign that formulas know. */
export const formulaInLine = (latex: string): string =>
  formula(latex)
    .replace(/\\[\s\S]|\$/g, (hit) => (hit === "$" ? "\\$" : hit))
    .replace(/\s*[\r\n]\s*/g, " ");

/** Words in one line, with a backslash before each sign that would mean something. */
export const escaped = (text: string, signs: RegExp): string =>
  text.replace(signs, "\\$&").replace(/\s*[\r\n]\s*/g, " ");

/** Words between square brackets: a name, a label. */
export const inBrackets = (text: string): string => escaped(text, /[[\]\\<]/g);

/** The title of a link or a picture, without the quotes around it. */
export const inQuotes = (text: string): string => escaped(text, /["\\<]/g);

/** The address of a link or a picture, between its round brackets. */
export function address(url: string): string {
  const safe = url.replace(/[<>\r\n\t]/g, encodeURIComponent);
  // Every `(` has its `)`: such an address is read right as it is.
  return /^[^() \\]*(?:\([^() \\]*\)[^() \\]*)*$/.test(safe)
    ? safe
    : `<${safe.replaceAll("\\", "%5C")}>`;
}

/** An address that stands for itself: `<https://example.com>`; one without a scheme is a link with its own words. */
export const bareAddress = (url: string): string =>
  /^[a-z][a-z0-9+.-]{1,31}:/i.test(url)
    ? `<${url.replace(/[<>\s]/g, encodeURIComponent)}>`
    : `[${inBrackets(url)}](${address(url)})`;

/** A `$` with which a formula would begin here, or could in the words after it. */
const FORMULA_START = /\$(?=\$|(?![\s$])(?:\\.|[^$\\\n])+?(?<!\s)\$(?!\d)|$)/;

/** Words with `$` that are no formula: every one has its backslash as soon as one needs it. */
export const noFormula = (text: string): string =>
  FORMULA_START.test(text) ? text.replaceAll("$", "\\$") : text;

/**
 * The lines of a paragraph, none of which begins a heading, a list, a line, a table or a box. The spaces before the
 * first word would be gone, or make code of it.
 */
export const onlyLines = (text: string): string =>
  text
    .replace(/^[ \t]/, (space) => `&#${space.charCodeAt(0)};`)
    .replace(/^([^\S\n]*)(?=[-+](?:\s|$)|#{1,6}(?:\s|$)|=+[ \t]*$|[|:-][-|: \t]*$|:::)/gm, "$1\\")
    .replace(/^([^\S\n]*\d{1,9})(?=[.)](?:\s|$))/gm, "$1\\");

/** Words that look like an address become one when they are read, with every backslash in them: these stay words. */
export const noBackslashInUrl = (text: string): string =>
  text
    .replace(/(https?|ftp):(?=\/\/[^\s<]*\\)/gi, "$1&#58;")
    .replace(/(www)\.(?=[^\s<]*\\)/gi, "$1&#46;");
