import { first } from "./press.ts";

/** A button of the editor that says that what it opens is open, also when keys opened it. */
export const openButtonIn = (path: readonly EventTarget[]): Element | null =>
  first(path, ".satrain-btn[aria-haspopup][aria-expanded=true]");

/** Did it land in words that can be edited (and not on a picture or a button among them)? */
export const inText = (path: readonly EventTarget[]): boolean =>
  first(path, "[contenteditable]")?.getAttribute("contenteditable") === "true";
