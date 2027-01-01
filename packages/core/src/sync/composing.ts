import { Plugin, TextSelection } from "../kernel/index.ts";

/**
 * A word that an input method is composing gets a text node of its own. Otherwise it is part of the text around it, and
 * when somebody else changes a letter anywhere in that text the browser loses the word that is being composed: it ends
 * early, and the next key brings its beginning a second time. The engine does so by itself for a word that begins with
 * marks of its own, and that is how it is asked here. Not on Android: a keyboard there takes up words that are written
 * already, and must find them as they are.
 */
export const ownWord = (): Plugin =>
  new Plugin({
    props: {
      handleDOMEvents: {
        compositionstart(view) {
          const { selection, storedMarks, tr } = view.state;
          const android = /Android/.test(
            view.dom.ownerDocument.defaultView?.navigator.userAgent ?? "",
          );
          if (android || storedMarks || !(selection instanceof TextSelection) || !selection.empty)
            return false;
          view.dispatch(tr.setStoredMarks(selection.$head.marks()));
          return false;
        },
      },
    },
  });
