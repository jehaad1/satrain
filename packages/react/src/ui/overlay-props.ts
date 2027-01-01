import type { VirtualElement } from "@floating-ui/dom";
import type { ReactNode } from "react";
import type { AnchoredOptions } from "../geometry/use-anchored.ts";

/** Props of {@link Overlay}. */
export interface OverlayProps extends AnchoredOptions {
  readonly anchor: Element | VirtualElement | null;
  readonly open: boolean;
  readonly className: string;
  readonly role?: string;
  readonly label?: string;
  readonly children: ReactNode;
  /** Called on Esc (`"escape"`), on a press beside it (`"outside"`), or when its anchor left the document (`"detached"`). */
  readonly onDismiss?: (reason: "escape" | "outside" | "detached") => void;
  /**
   * `"press"` (default): a press anywhere beside it closes it, in the text too, and still does what it would have done.
   * `"caret"`: for a list that follows what is typed. A press in the editor only moves the caret; whoever opened the list
   * closes it when the caret has left the words.
   *
   * @since 0.1.0
   */
  readonly closedBy?: "press" | "caret";
  /** Direction of the anchored block (logical placements resolve against it). */
  readonly dir?: "ltr" | "rtl";
  /** Focus the first focusable element when opened; restore focus on close. */
  readonly manageFocus?: boolean;
  /**
   * On a phone it opens as a sheet at the bottom of the screen: for a surface that takes the focus from the text. A list
   * that follows what is typed (`"typing"`) stands on the keyboard instead, in the place of the toolbar.
   */
  readonly sheet?: boolean | "typing";
  readonly id?: string;
}
