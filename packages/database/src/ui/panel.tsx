import { clearAboveSheet, Popover } from "@satrain/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";

/** Tells the enclosing {@link Panel} that a menu opened (`true`) or closed (`false`) on top of it. */
type NestedMenu = (open: boolean) => void;
const NestedMenuContext = createContext<NestedMenu>(() => undefined);

/** For a control that opens a menu: report its open state to the panel around it (does nothing outside a panel). */
export function useNestedMenu(): NestedMenu {
  const report = useContext(NestedMenuContext);
  const open = useRef(false);
  // A control that unmounts with its menu open must not leave the panel undismissable.
  useEffect(
    () => () => {
      if (open.current) report(false);
      open.current = false;
    },
    [report],
  );
  return useCallback(
    (on) => {
      if (open.current === on) return;
      open.current = on;
      report(on);
    },
    [report],
  );
}

/**
 * The sheet of a phone takes the lower half of the screen: what is edited moves up and stays in sight (EC-DBX-128). It
 * stands in the panel, so it comes when the sheet does.
 */
function InSight({ anchor }: { readonly anchor: HTMLElement | null }): null {
  useEffect(() => {
    if (!anchor) return;
    const root = anchor.getRootNode();
    const page = root instanceof ShadowRoot ? root : anchor.ownerDocument;
    const sheet = [...page.querySelectorAll<HTMLElement>(".satrain-dock")].at(-1);
    return sheet ? clearAboveSheet(anchor, sheet) : undefined;
  }, [anchor]);
  return null;
}

/**
 * The database's popover: the editor's `Popover` that stays open while a menu of one of its controls is dismissed, so
 * `Esc` closes one layer at a time.
 */
export function Panel({
  anchor,
  dir,
  label,
  onDismiss,
  children,
}: {
  readonly anchor: HTMLElement | null;
  readonly dir: "ltr" | "rtl";
  readonly label: string;
  readonly onDismiss: () => void;
  readonly children: React.ReactNode;
}): React.JSX.Element {
  // A panel over a panel counts as its menu: Esc closes the one on top only.
  const above = useNestedMenu();
  useEffect(() => {
    above(true);
    return () => above(false);
  }, [above]);
  const menus = useRef(0);
  /** How many menus were open when the latest key was pressed: such an `Esc` closes the menu, not the panel. */
  const menusAtKey = useRef(0);
  const latest = useRef(onDismiss);
  latest.current = onDismiss;
  const nested = useMemo<NestedMenu>(
    () => (on) => {
      menus.current += on ? 1 : -1;
    },
    [],
  );
  const dismiss = useCallback((reason: "escape" | "outside" | "detached"): void => {
    if (reason !== "escape" || menusAtKey.current === 0) latest.current();
  }, []);
  useEffect(() => {
    const win = anchor?.ownerDocument.defaultView;
    if (!win) return;
    // On the window: before the menu and the popover, which listen on the document, hear of it.
    const onKey = (): void => {
      menusAtKey.current = menus.current;
    };
    win.addEventListener("keydown", onKey, true);
    return () => win.removeEventListener("keydown", onKey, true);
  }, [anchor]);
  return (
    <NestedMenuContext.Provider value={nested}>
      <Popover anchor={anchor} open dir={dir} label={label} onDismiss={dismiss}>
        {children}
        <InSight anchor={anchor} />
      </Popover>
    </NestedMenuContext.Provider>
  );
}
