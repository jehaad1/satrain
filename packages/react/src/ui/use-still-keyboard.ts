import type { SatrainEditor } from "@satrain/core";
import { useEffect } from "react";

/** What is selected as a whole by a tap: there is nothing to type into. */
const WHOLE = ".satrain-media__frame, .satrain-embed, hr";

/**
 * A picture, an embed or a line that is tapped is selected, and a keyboard would only take half of the screen for nothing.
 * A phone opens it, and slides the page for it, whenever something editable gets the focus. So the text is not editable
 * for the browser, only for the browser, while such a thing is selected by a finger; the next tap in the text finds it
 * editable again. A finger that comes down on a picture to scroll changes nothing: who is writing keeps the caret and the
 * keyboard.
 */
export function useStillKeyboard(editor: SatrainEditor, root: HTMLElement | null): void {
  useEffect(() => {
    if (!root) return;
    let still = false;
    const say = (now: boolean): void => {
      if (now === still || !editor.isMounted || !editor.isEditable) return;
      still = now;
      const { dom } = editor.tiptap.view;
      dom.setAttribute("contenteditable", String(!now));
      // Without this it could not have the focus, and the keys of a real keyboard would go nowhere.
      if (now) dom.setAttribute("tabindex", "-1");
      else dom.removeAttribute("tabindex");
      dom.toggleAttribute("data-still", now);
    };
    const wholeSelected = (): boolean => "node" in editor.tiptap.state.selection;
    const whole = (e: PointerEvent): boolean | null => {
      const target = e.target instanceof Element ? e.target : null;
      if (e.pointerType !== "touch" || !target?.closest(".satrain-prose")) return null;
      return target.closest(WHOLE) !== null;
    };
    const down = (e: PointerEvent): void => {
      const on = whole(e);
      // While somebody writes it waits for the finger to lift: only then is it a tap.
      if (on !== null && !(on && editor.isFocused && !still)) say(on);
    };
    const up = (e: PointerEvent): void => {
      if (whole(e)) say(true);
    };
    // The page took the finger: it scrolls.
    const cancel = (): void => {
      if (!wholeSelected()) say(false);
    };
    const moved = (): void => {
      if (!wholeSelected()) say(false);
    };
    root.addEventListener("pointerdown", down, true);
    root.addEventListener("pointerup", up, true);
    root.addEventListener("pointercancel", cancel, true);
    const stop = editor.on("selectionChange", moved);
    return () => {
      root.removeEventListener("pointerdown", down, true);
      root.removeEventListener("pointerup", up, true);
      root.removeEventListener("pointercancel", cancel, true);
      stop();
      say(false);
    };
  }, [editor, root]);
}
