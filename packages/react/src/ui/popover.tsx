import { Overlay, type OverlayProps } from "./overlay.tsx";

/**
 * A dialog-like floating panel (link editor, pickers). Focus moves in on open and returns on close.
 * @example
 * ```tsx
 * import { Popover } from "@satrain/react";
 *
 * export const Card = (props: { anchor: HTMLElement | null; onClose: () => void }) => (
 *   <Popover open anchor={props.anchor} label="Details" onDismiss={props.onClose}>
 *     <p>Details</p>
 *   </Popover>
 * );
 * ```
 */
export function Popover(
  props: Omit<OverlayProps, "className" | "role" | "manageFocus">,
): React.JSX.Element | null {
  return <Overlay beside sheet {...props} className="satrain-popover" role="dialog" manageFocus />;
}
