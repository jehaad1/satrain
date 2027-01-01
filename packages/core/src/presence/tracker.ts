import { isRemote } from "../internal/transactions.ts";
import { Mapping, type ProseNode, type Transaction } from "../kernel/index.ts";
import { follow } from "../sync/follow.ts";
import { goAlong } from "../sync/go-along.ts";
import { createLetterIds, type LetterIds } from "../sync/letter-ids.ts";
import type { PresenceUser } from "../sync/types.ts";
import { locateBlocks } from "./locate.ts";
import { resolveStablePoint } from "./stable-range.ts";

/** Where another person is in the document of this editor, as it is now. */
export interface Place {
  readonly user: PresenceUser;
  from: number;
  to: number;
  /** Where the caret itself is: at `to`, unless they selected backward. */
  readonly backward: boolean;
  /** `from` and `to` are the positions of two cells, the corners of what is selected. */
  readonly cells: boolean;
  /** The person did something since the last look (moved, typed, came in): time to show their name. */
  acted: boolean;
}

/** Follows the other people's carets through edits, between two messages from them. */
export interface PresenceTracker {
  readonly places: ReadonlyMap<string, Place>;
  /** The list of people, or what they published, changed. */
  update(users: readonly PresenceUser[], doc: ProseNode): void;
  /** The document changed here (a change, and what plugins added to it): carets stay with their text. */
  follow(...trs: readonly Transaction[]): void;
}

/** One caret in one block, or a person without one. */
const placeKey = (u: PresenceUser): string => JSON.stringify(u.selection ?? null);

/**
 * People publish a block and an offset. That is only true for the document they had at that moment, so a place that was
 * not published anew is kept as it was mapped here; reading it again would make the caret jump back for a moment.
 * `letters`: the numbers of the letters, when the editor has them. An adapter that is not made with our kit has none, and
 * then they are counted here.
 */
export function createPresenceTracker(
  letters: () => LetterIds | null = () => null,
): PresenceTracker {
  const own = createLetterIds();
  const counted = (trs: readonly Transaction[]): LetterIds => {
    for (const tr of trs) follow(own, tr);
    return own;
  };
  const places = new Map<string, Place>();
  const published = new Map<string, string>();
  const forgetMissing = (users: readonly PresenceUser[]): void => {
    const here = new Set(users.map((u) => u.id));
    for (const id of [...published.keys(), ...places.keys()])
      if (!here.has(id)) {
        published.delete(id);
        places.delete(id);
      }
  };
  return {
    places,
    update(users, doc) {
      const wanted = new Set<string>();
      const moved = users.filter((u) => published.get(u.id) !== placeKey(u) || !places.has(u.id));
      for (const { selection } of moved)
        if (selection) wanted.add(selection.start?.blockId).add(selection.end?.blockId); // it may be anything
      const located = locateBlocks(doc, wanted);
      forgetMissing(users);
      for (const user of users) {
        const before = places.get(user.id);
        if (!moved.includes(user)) {
          if (before)
            places.set(user.id, { ...before, user, acted: before.acted || user.typing === true });
          continue;
        }
        const { selection } = user;
        const a = selection && resolveStablePoint(doc, selection.start, located);
        const b = selection && resolveStablePoint(doc, selection.end, located);
        // A block that has not arrived yet: ask again with the next change.
        if (!selection || typeof a !== "number" || typeof b !== "number") {
          places.delete(user.id);
          if (selection) published.delete(user.id);
          else published.set(user.id, placeKey(user));
          continue;
        }
        published.set(user.id, placeKey(user));
        places.set(user.id, {
          user,
          from: Math.min(a, b),
          to: Math.max(a, b),
          backward: selection.backward === true,
          cells: selection.cells === true,
          acted: true,
        });
      }
    },
    follow(...all) {
      const trs = all.filter((tr) => tr.docChanged);
      const [first, last] = [trs[0], trs.at(-1)];
      if (!first || !last || places.size === 0) return;
      const mapping = new Mapping();
      for (const tr of trs) mapping.appendMapping(tr.mapping);
      const ids = letters() ?? counted(trs);
      const go = (pos: number, side: -1 | 1, isRange: boolean): number | null =>
        goAlong(ids, first.before, last.doc, mapping, pos, side, isRange);
      // A move or an undo takes words away and writes them at another place: a caret in them goes along.
      const went = [...places.values()].flatMap((place) => {
        if (place.cells) return [];
        const empty = place.from === place.to;
        const to = go(place.to, -1, !empty);
        const from = empty ? to : go(place.from, 1, true);
        return to === null || from === null ? [] : [{ place, from, to }];
      });
      for (const tr of trs) step(tr);
      for (const { place, from, to } of went)
        Object.assign(place, { from: Math.min(from, to), to: Math.max(from, to) });
    },
  };

  function step(tr: Transaction): void {
    // Text that comes in at a caret from outside is most likely that person's: the caret goes with it. Mine does not
    // push theirs.
    const side = isRemote(tr) ? 1 : -1;
    for (const place of places.values()) {
      if (place.cells) {
        place.from = tr.mapping.map(place.from, 1);
        place.to = tr.mapping.map(place.to, 1);
        continue;
      }
      const empty = place.from === place.to;
      place.to = tr.mapping.map(place.to, empty ? side : -1);
      place.from = empty ? place.to : Math.min(place.to, tr.mapping.map(place.from, 1));
    }
  }
}
