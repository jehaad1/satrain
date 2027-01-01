import type { Delta, Letters } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";

/** One step of the undo: every change in it. */
export type Step = readonly Delta[];

/** What a step did in the end: what it wrote and took away again is neither. */
export interface Sum {
  readonly wrote: ReadonlySet<number>;
  readonly took: ReadonlySet<number>;
  readonly lines: readonly Letters[];
  readonly made: ReadonlySet<string>;
  readonly removed: ReadonlySet<string>;
  readonly marked: ReadonlySet<number>;
  /** What the step that was undone had written and somebody else had taken away. */
  readonly away: ReadonlySet<number>;
}

/** Adds up the changes of a step. The letters have the numbers they are known by now. */
export function sumOf(ids: LetterIds, step: Step): Sum {
  const [wrote, took, marked] = [new Set<number>(), new Set<number>(), new Set<number>()];
  const [made, removed] = [new Set<string>(), new Set<string>()];
  const lines: Letters[] = [];
  const move = <T>(one: T, from: Set<T>, to: Set<T>): void => {
    if (!from.delete(one)) to.add(one);
  };
  for (const delta of step) {
    for (const id of delta.wrote) move(ids.now(id), took, wrote);
    for (const line of delta.took) {
      const now = line.ids.map((id) => (id === null ? null : ids.now(id)));
      for (const id of now) if (id !== null) move(id, wrote, took);
      lines.push({ ...line, ids: now });
    }
    for (const id of delta.made) move(id, removed, made);
    for (const id of delta.removed) move(id, made, removed);
    for (const id of delta.marked) marked.add(ids.now(id));
  }
  const away = new Set(step.flatMap((delta) => (delta.away ?? []).map(ids.now)));
  return {
    ...{ wrote, took, made, removed, marked, away },
    // (The last one that took a letter knows best where it was.)
    lines: lines.reverse().map((line) => ({
      ...line,
      ids: line.ids.map((id) => (id !== null && took.has(id) ? id : null)),
    })),
  };
}

/** The steps with one more change in the last of them. */
export const onTop = (steps: readonly Step[], delta: Delta): readonly Step[] => [
  ...steps.slice(0, -1),
  [...(steps.at(-1) ?? []), delta],
];
