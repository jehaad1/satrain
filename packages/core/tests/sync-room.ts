import { afterEach, beforeEach, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  createContentEngine,
  createEditor,
  type JSONObject,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});
export const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

export interface Room {
  readonly editors: readonly SatrainEditor[];
  /** Clients whose network is down. */
  readonly down: Set<number>;
  /** What a client reported, other than the network being down. `settle` throws it: nothing goes wrong quietly. */
  readonly faults: unknown[];
  settle(): Promise<void>;
  /** Everybody goes, before the test is over: one of many rooms. */
  close(): void;
}

/** Editors on one document; a client in `down` cannot reach the server. */
export async function room(
  content: JSONObject,
  count = 2,
  latency = (): number => 0,
): Promise<Room> {
  const authority = createMemoryAuthority(engine.compiled.schema, engine.load(content).json);
  const down = new Set<number>();
  const editors: SatrainEditor[] = [];
  const faults: unknown[] = [];
  const onError = (error: unknown): void => {
    if (!(error instanceof Error && error.message === "network")) faults.push(error);
  };
  for (let i = 0; i < count; i++) {
    const wire = async <R>(run: () => Promise<R>): Promise<R> => {
      await new Promise((r) => setTimeout(r, latency()));
      if (down.has(i)) throw new Error("network");
      return run();
    };
    const sync = await openOtSync({
      transport: {
        load: () => authority.load(),
        submit: (v, s, c) => wire(() => authority.submit(v, s, c)),
        pull: (v) => wire(() => authority.pull(v)),
        subscribe: (cb) => authority.subscribe(cb),
      },
      clientId: `c${i}`,
      retryMs: { min: 2, max: 10 },
      onError,
    });
    const e = createEditor({ preset: "blocks", sync });
    const el = document.createElement("div");
    document.body.append(el);
    e.mount(el);
    open.push(e);
    editors.push(e);
  }
  await pass(20);
  const settle = async (): Promise<void> => {
    for (let round = 0; round < 500; round++) {
      await pass(8);
      if (editors.every((e) => e.sync?.pending.getSnapshot() === 0)) break;
    }
    await pass(40);
    const [fault] = faults;
    if (fault) throw fault;
  };
  const close = (): void => {
    for (const e of editors) {
      open.splice(open.indexOf(e), 1);
      if (!e.isDestroyed) e.destroy();
    }
    document.body.replaceChildren();
  };
  return { editors, down, faults, settle, close };
}
