import { useRef } from "react";
import type { MenuProps } from "../ui/menu.tsx";
import { gate } from "./gate.tsx";

const MenuImpl = gate<MenuProps>(() => import("../ui/menu.tsx").then((m) => m.Menu));
/** Fetch the code of the lists before one is asked for: when the pointer or the focus comes to a button that has one. */
export const warmMenu = (): void => {
  import("../ui/menu.tsx").catch(() => undefined); // offline: opening it asks again
};
/** Lazy gate of `Menu`: a button that has a list costs no more than a button until the list is wanted. */
export function MenuGate(props: MenuProps): React.JSX.Element | null {
  const wanted = useRef(false);
  wanted.current ||= props.open;
  return wanted.current ? <MenuImpl {...props} /> : null;
}
