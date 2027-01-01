import type { Translator } from "@satrain/core";
import { useEffect, useState } from "react";
import { whenIdle } from "../hooks/when-idle.ts";
import { hasAllMessages } from "./has-all.ts";

/**
 * Fetch the words of menus and panels when the browser is idle, and draw once more with them: a host's own part may
 * show one (`editor.t.t("comment.title")`) though nothing lazy was opened yet. Returns whether they are here.
 */
export function useLaterMessages(t: Translator): boolean {
  const [here, setHere] = useState(() => hasAllMessages(t));
  useEffect(() => {
    if (hasAllMessages(t)) {
      setHere(true);
      return;
    }
    let live = true;
    const stop = whenIdle(window, () => {
      import("./more.ts").then(
        ({ MORE_MESSAGES }) => {
          if (!live) return;
          t.extend(MORE_MESSAGES);
          setHere(true);
        },
        () => undefined, // offline: the first lazy part asks again
      );
    });
    return () => {
      live = false;
      stop();
    };
  }, [t]);
  return here;
}
