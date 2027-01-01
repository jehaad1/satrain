import { Drawing } from "@satrain/react";
import { ACTION_ICONS } from "./action-icons.ts";

/** The drawing beside an action in the menu; an action of the host has none and keeps its place. */
export function ActionIcon({ id }: { readonly id: string }): React.JSX.Element {
  return <Drawing name={`ai-${id}`} path={ACTION_ICONS[id as keyof typeof ACTION_ICONS]} />; // as-ok: undefined for others
}
