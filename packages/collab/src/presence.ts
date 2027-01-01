import {
  createStore,
  type PresenceAdapter,
  type PresenceUser,
  type StableRange,
  type UserRef,
} from "@satrain/core";
import type { Awareness } from "y-protocols/awareness";

// module-state-ok: immutable color set. One brightness for all: white text reads on each (4.5:1), and each stands out from
// the light and the dark page (3.8:1). No two are near each other, and none is a dark red, a brown or an orange that reads as one.
const PALETTE: readonly string[] = [
  "#0174e0", // blue
  "#d1328e", // pink
  "#08873e", // green
  "#815ae5", // violet
  "#687690", // slate
  "#0b8282", // teal
  "#b048c1", // purple
  "#de2f31", // red
];

/**
 * A deterministic color per user id: the same person has the same color on every client.
 * @example
 * ```tsx
 * import { colorFor } from "@satrain/collab";
 *
 * colorFor("user-1"); // the same color for the same person, everywhere
 * ```
 */
export function colorFor(id: string): string {
  return freeColor(id, new Set());
}

/** The color of this person, or the next one that nobody here has. */
function freeColor(id: string, taken: ReadonlySet<unknown>): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  const at = h % PALETTE.length;
  const inTurn = [...PALETTE.slice(at), ...PALETTE.slice(0, at)];
  return inTurn.find((color) => !taken.has(color)) ?? inTurn[0] ?? "";
}

interface AwarenessState {
  user?: { id?: unknown; name?: unknown; color?: unknown; avatarUrl?: unknown };
  selection?: StableRange | null;
  typing?: boolean;
  focusedBlock?: string | null;
}

/**
 * Presence over a Yjs `Awareness`: everyone but me, one entry per user id (two tabs of one person show once),
 * colors from the id, a free one when somebody here has it already. Local state is published through `setLocal` (callers throttle).
 */
export function yjsPresence(awareness: Awareness, user: UserRef | undefined): PresenceAdapter {
  const store = createStore<readonly PresenceUser[]>([]);
  const compute = (): readonly PresenceUser[] => {
    const byId = new Map<string, PresenceUser>();
    awareness.getStates().forEach((raw, clientId) => {
      if (clientId === awareness.clientID) return;
      const s = raw as AwarenessState;
      const id = typeof s.user?.id === "string" ? s.user.id : `client-${clientId}`;
      const name = typeof s.user?.name === "string" ? s.user.name : "Anonymous";
      const found: PresenceUser = {
        id,
        name,
        color: typeof s.user?.color === "string" ? s.user.color : colorFor(id),
        ...(typeof s.user?.avatarUrl === "string" ? { avatarUrl: s.user.avatarUrl } : {}),
        ...(s.selection !== undefined ? { selection: s.selection } : {}),
        ...(typeof s.typing === "boolean" ? { typing: s.typing } : {}),
        ...(s.focusedBlock !== undefined ? { focusedBlock: s.focusedBlock } : {}),
      };
      // Two tabs of the same user: the one with a selection wins, otherwise the first seen.
      const prev = byId.get(id);
      if (!prev || (!prev.selection && found.selection)) byId.set(id, found);
    });
    return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
  };
  const onChange = (): void => {
    const next = compute();
    const prev = store.getSnapshot();
    const same =
      prev.length === next.length &&
      prev.every((p, i) => JSON.stringify(p) === JSON.stringify(next[i]));
    if (!same) store.set(next);
  };
  let color = "";
  /** Tell who I am. Of two people with one color the later one takes another, unless the host chose it. */
  const introduce = (): void => {
    if (!user) return;
    const taken = new Set<unknown>();
    for (const [client, raw] of awareness.getStates()) {
      const other = (raw as AwarenessState).user; // as-ok: every field is checked where it is read
      if (client < awareness.clientID && other?.id !== user.id) taken.add(other?.color);
    }
    const next =
      user.color ?? (color !== "" && !taken.has(color) ? color : freeColor(user.id, taken));
    if (next === color) return;
    color = next;
    awareness.setLocalStateField("user", {
      id: user.id,
      name: user.name,
      color,
      ...(user.avatarUrl ? { avatarUrl: user.avatarUrl } : {}),
    });
  };
  introduce();
  awareness.on("change", introduce);
  awareness.on("change", onChange);
  onChange();
  return {
    users: store,
    setLocal(state) {
      for (const [k, v] of Object.entries(state)) awareness.setLocalStateField(k, v);
    },
    destroy() {
      awareness.off("change", introduce);
      awareness.off("change", onChange);
      // Leaving: peers would otherwise see this person until their timeout (30 s), with the connection still open.
      awareness.setLocalState(null);
    },
  };
}
