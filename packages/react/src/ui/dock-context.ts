import { type Context, createContext } from "react";

/** What has the focus instead of the text: a sheet in the place of the docked toolbar, or a panel beside it (a tablet). */
export type Docked = "sheet" | "panel";

/** Tells the docked toolbar what opened from it, and `null` when that is gone: the toolbar it hangs from stays. */
export const DockContext: Context<((now: Docked | null) => void) | null> = createContext<
  ((now: Docked | null) => void) | null
>(null);
