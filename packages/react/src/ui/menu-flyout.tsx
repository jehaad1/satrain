import { type ReactNode, type RefObject, useMemo } from "react";
import { besideRow } from "../geometry/beside-row.ts";
import { Overlay } from "./overlay.tsx";

/** Air between a list and the one that opens beside it (px). */
const BESIDE = 4;

/** The place of the list one level down, beside its row. */
export function MenuFlyout({
  from,
  rowId,
  boxRef,
  onClose,
  children,
}: {
  /** The list with the row. */
  readonly from: HTMLElement;
  readonly rowId: string;
  /** Where the box of the open list is kept, for the way of the pointer to it. */
  readonly boxRef: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): React.JSX.Element | null {
  const anchor = useMemo(() => {
    const row = from.querySelector(`#${CSS.escape(rowId)}`);
    return row ? besideRow(from, row) : null;
  }, [from, rowId]);
  if (!anchor) return null;
  return (
    <Overlay
      open
      anchor={anchor}
      placement={anchor.side === "left" ? "left-start" : "right-start"}
      offset={BESIDE}
      className="satrain-menu satrain-submenu"
      // A press beside it is for the lists below: one that is beside them all closes them all.
      onDismiss={(reason) => reason !== "outside" && onClose()}
    >
      <div
        ref={(el) => {
          boxRef.current = el?.closest<HTMLElement>(".satrain-menu") ?? null;
        }}
      >
        {children}
      </div>
    </Overlay>
  );
}
