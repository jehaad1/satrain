/** Injectable clock (deterministic tests, fake timers, replay). */
export interface Clock {
  now(): number;
}
/** Injectable randomness source returning floats in `[0, 1)`. */
export type Rng = () => number;

/** The real clock. */
export const systemClock: Clock = { now: () => Date.now() };

/** Default RNG: `crypto.getRandomValues` when present, `Math.random` as a last resort. */
export function systemRng(): Rng {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } })
    .crypto;
  if (c?.getRandomValues) {
    // Drawn in batches: a call into the browser costs the same for one number as for many, and an id takes twelve.
    const buf = new Uint32Array(256);
    let next = buf.length;
    return () => {
      if (next === buf.length) {
        c.getRandomValues?.(buf);
        next = 0;
      }
      return (buf[next++] ?? 0) / 4294967296;
    };
  }
  return Math.random;
}

/** Structured logger; the host decides where output goes (default: silent). */
export interface Logger {
  debug(message: string, data?: unknown): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

/** A logger that discards everything. */
export const silentLogger: Logger = {
  debug() {
    /* discarded */
  },
  info() {
    /* discarded */
  },
  warn() {
    /* discarded */
  },
  error() {
    /* discarded */
  },
};
