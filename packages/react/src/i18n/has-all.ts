import type { Translator } from "@satrain/core";

/** Are the words of menus and panels here (`MORE_MESSAGES`), or only those of the first paint? */
export const hasAllMessages = (t: Translator): boolean => t.has("comment.title");
