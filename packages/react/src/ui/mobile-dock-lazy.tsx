import { lazyPart } from "../lazy/lazy-part.tsx";
import type { MobileDockProps } from "./mobile-dock.tsx";

const Dock = lazyPart<MobileDockProps>(() => import("./mobile-dock.tsx").then((m) => m.MobileDock));
const List = lazyPart<MobileDockProps>(() => import("./mobile-list.tsx").then((m) => m.MobileList));

/** The sheet of a phone, in a chunk of its own. */
export function MobileDockGate(props: MobileDockProps): React.JSX.Element {
  return <Dock {...props} />;
}

/** The list a phone shows on its keyboard while something is typed for it, in a chunk of its own. */
export function MobileListGate(props: MobileDockProps): React.JSX.Element {
  return <List {...props} />;
}
