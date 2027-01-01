import { Plugin, PluginKey } from "../../kernel/index.ts";

/** What the plugin needs from the editor: its undo and redo, read when the event arrives (bound to the live state). */
export interface HistoryCommands {
  undo(): boolean;
  redo(): boolean;
}

/** Keys that write or take away. Not a drop, a dictated or a corrected word: those are meant for the page. */
const TYPED = /^(insert(Text|Paragraph|LineBreak)|delete.*)$/;

/**
 * Safari types into the last selection of the page also while a button or a menu has the focus: Backspace in an open
 * menu took the selected words away (EC-INP-30). What has the focus is not a field, and it is not the page.
 */
function elsewhere(root: Document | ShadowRoot): boolean {
  const at = root.activeElement as (Element & { readonly isContentEditable?: boolean }) | null; // as-ok: optional field
  return at !== null && at.localName !== "body" && at.isContentEditable === false;
}

/**
 * Native undo/redo (`beforeinput` `historyUndo` / `historyRedo`: the iOS toolbar and shake gesture, Android keyboards,
 * the macOS Edit menu) act on the editor's own history instead of the browser's, which knows nothing of ProseMirror's
 * document. Ignored (but still canceled) while an IME composition is open, like `Mod-z`.
 */
export function historyInputPlugin(commands: () => HistoryCommands): Plugin {
  return new Plugin({
    key: new PluginKey("satrainHistoryInput"),
    props: {
      handleDOMEvents: {
        beforeinput(view, event) {
          const type = (event as InputEvent).inputType;
          if (TYPED.test(type) && elsewhere(view.root)) {
            event.preventDefault();
            return true;
          }
          if (type !== "historyUndo" && type !== "historyRedo") return false;
          event.preventDefault();
          if (!view.composing) {
            const history = commands();
            if (type === "historyUndo") history.undo();
            else history.redo();
          }
          return true;
        },
      },
    },
  });
}
