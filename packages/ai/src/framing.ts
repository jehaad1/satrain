/** Text that is data cannot end the place it stands in, or pass for the id of a block or the caret (EC-AIX-38). */
export const asData = (text: string): string =>
  text.replace(/<(?=\/?\s*(?:document|selection|context)\b|!--\s*(?:id:|caret))/gi, "&lt;");

/** Where the caret is, in the document that the model reads. */
export const CARET = "<!--caret-->";

/** Ids and the caret are for the model to read; an answer that repeats them is freed of them. */
export const withoutMarkers = (text: string): string =>
  text.replace(/<!--\s*(?:id:[^>]*|caret\s*)-->[ \t]*\n?/g, "");
