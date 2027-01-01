import type { DatabaseHost, SatrainEditor } from "@satrain/core";
import { activeElementOf } from "../geometry/dom-root.ts";

/** How long the field of the name may take to open once the code is here, ms. */
const FIELD_MS = 1500;

/**
 * What is typed while a picked database is on its way is its name. The block is selected then, so the first letter would
 * take its place instead. Returns what to call when the code is here (`true`) or will not come (`false`).
 */
export function keepName(
  editor: SatrainEditor,
  picked: () => DatabaseHost | undefined,
): (here: boolean) => void {
  if (!editor.isMounted) return () => undefined;
  const { dom } = editor.tiptap.view;
  let name = "";
  let block: DatabaseHost | undefined;
  const onKey = (e: KeyboardEvent): void => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    block ??= picked();
    if (!block) return;
    if (e.key.length === 1) name += e.key;
    else if (e.key === "Backspace" && name) name = [...name].slice(0, -1).join("");
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const stop = (): void => dom.removeEventListener("keydown", onKey, true);
  dom.addEventListener("keydown", onKey, true);
  return (here) => {
    if (!here) return stop();
    const until = Date.now() + FIELD_MS;
    const land = (): void => {
      const field = activeElementOf(dom);
      const open = field instanceof HTMLInputElement && field.closest(".satrain-database");
      if (!open && Date.now() < until) {
        setTimeout(land, 16);
        return;
      }
      stop();
      if (open && name) dom.ownerDocument.execCommand("insertText", false, name);
    };
    land();
  };
}
