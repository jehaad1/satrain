import { appendFileSync } from "node:fs";

/** One of the seeds of a random test. */
export interface Run {
  readonly seed: number;
  readonly run: number;
  /** For half of the seeds every letter of the first page is there once. (Not for those from before, below 2^31.) */
  readonly isApart: boolean;
  /** Stands in the line of this run in the log, green or red. */
  readonly note: (what: string) => void;
}

/**
 * Random runs, each with a seed of its own. `SATRAIN_FUZZ_SEED` repeats one (or several, with commas), and
 * `SATRAIN_FUZZ_RUNS` says how many there are. With `SATRAIN_FUZZ_LOG` every run that ended is a line in that file,
 * green or red, and a red one does not stop the others: so the runs that were really done can be counted. With
 * `SATRAIN_FUZZ_STOP` it does. Fails when one was red, and when there were fewer than were asked for.
 */
export async function hunt(
  name: string,
  runs: number,
  one: (run: Run) => Promise<void>,
): Promise<void> {
  const asked = (process.env["SATRAIN_FUZZ_SEED"] ?? "").split(",").map(Number).filter(Boolean);
  const log = process.env["SATRAIN_FUZZ_LOG"];
  const seeds =
    asked.length > 0
      ? asked
      : Array.from({ length: runs }, () => Math.floor(Math.random() * 2 ** 32));
  const red: unknown[] = [];
  let done = 0;
  for (const [run, seed] of seeds.entries()) {
    let error: unknown = null;
    const notes: string[] = [];
    try {
      await one({ seed, run, isApart: seed >= 2 ** 31, note: (what) => void notes.push(what) });
    } catch (cause) {
      error = cause ?? new Error("red");
    }
    done++;
    if (log) {
      const what = error === null ? "green" : `RED ${String(error).replaceAll("\n", " | ")}`;
      appendFileSync(log, `${[name, `seed=${seed}`, ...notes].join(" ")} ${what}\n`);
    }
    if (error === null) continue;
    if (!log) throw error;
    red.push(error);
    if (process.env["SATRAIN_FUZZ_STOP"]) break;
  }
  if (red.length > 0)
    throw new AggregateError(red, `${red.length} of ${done} runs of ${name} are red`);
  if (done < seeds.length) throw new Error(`${done} runs of ${seeds.length} were done`);
}

/** Fails with the problems themselves in the message, so that the log says what was wrong. */
export function none(problems: readonly string[], about: string): void {
  if (problems.length > 0) throw new Error(`${problems.join("; ")}\n${about}`);
}
