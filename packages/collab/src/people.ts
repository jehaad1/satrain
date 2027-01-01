import { type Awareness, applyAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import { encode, reader } from "./wire.ts";

/** Who speaks for which client id in a room. */
export interface People<Line extends object> {
  /** Pass on what a line says about its own people. What it says about those of another line is left out. */
  hear(line: Line, update: Uint8Array): void;
  /** The line closed: its people are gone. */
  leave(line: Line): void;
}

/** Ids one line may speak for: a browser has one for each of its tabs. */
const MOST = 100;

/**
 * A client id belongs to the line that brought it first, until that line closes or was silent for so long that the
 * others no longer see it (30 s). Clients of y-websocket send what they hear from others back, so a foreign id is no
 * reason to close a line. Whoever comes back over a new line while the old one still seems open is not heard yet; when
 * the old one is gone, `ask` tells the lines that spoke for the id to say who is there. Nothing they said before that
 * counts, so nobody who left is brought back by the words of another.
 */
export function createPeople<Line extends object>(
  awareness: Awareness,
  ask: (line: Line) => void,
): People<Line> {
  const owners = new Map<number, Line>();
  /** Lines that spoke for an id of another line, and may be who has it next. */
  const waiting = new Map<number, Set<Line>>();
  const counts = new Map<Line, number>();
  const count = (line: Line, by: number): void => {
    counts.set(line, (counts.get(line) ?? 0) + by);
  };
  const free = (ids: readonly number[]): void => {
    const lines = new Set<Line>();
    for (const id of ids) {
      const owner = owners.get(id);
      if (!owner) continue;
      owners.delete(id);
      count(owner, -1);
      for (const line of waiting.get(id) ?? []) if (line !== owner) lines.add(line);
      waiting.delete(id);
    }
    for (const line of lines) ask(line);
  };
  awareness.on(
    "update",
    ({ removed }: { readonly removed: readonly number[] }, origin: unknown) => {
      if (origin === "timeout") free(removed);
    },
  );
  return {
    hear(line, update) {
      const r = reader(update);
      const own: Uint8Array[] = [];
      for (let left = r.number(); left > 0; left--) {
        const [id, clock, state] = [r.number(), r.number(), r.bytes()];
        const isNews = !isGone(state) && clock > (awareness.meta.get(id)?.clock ?? -1);
        const owner = owners.get(id);
        if (owner && owner !== line) {
          if (isNews) waiting.set(id, (waiting.get(id) ?? new Set()).add(line));
          continue;
        }
        if (!owner) {
          if (!isNews || (counts.get(line) ?? 0) >= MOST) continue;
          owners.set(id, line);
          count(line, 1);
        }
        own.push(encode(id, clock, state));
      }
      if (own.length > 0) applyAwarenessUpdate(awareness, join([encode(own.length), ...own]), line);
    },
    leave(line) {
      for (const [id, lines] of waiting)
        if (lines.delete(line) && lines.size === 0) waiting.delete(id);
      const ids = [...owners].flatMap(([id, owner]) => (owner === line ? [id] : []));
      removeAwarenessStates(awareness, ids, null);
      free(ids);
      counts.delete(line);
    },
  };
}

/**
 * `null`: this person left. Clients say it of others too, whom they have not heard of for a while. Throws on what the
 * others could not read, before any of it is passed on.
 */
function isGone(state: Uint8Array): boolean {
  const words = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(state);
  const said: unknown = JSON.parse(words);
  if (typeof said !== "object" || Array.isArray(said))
    throw new Error("What somebody says about themselves is an object.");
  return said === null;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}
