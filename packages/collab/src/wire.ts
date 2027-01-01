/**
 * The messages between the members of a room: the y-websocket protocol (sync, awareness, permission), so any server
 * and client that speak it work, plus one of our own, `echo`. A server that knows it sends the number back once
 * everything before it is stored; one that does not ignores it.
 */
export const MESSAGE = { sync: 0, awareness: 1, auth: 2, queryAwareness: 3, echo: 100 } as const;

/** Second number of a `sync` message: what I have, what you are missing, one change. */
export const SYNC = { state: 0, missing: 1, update: 2 } as const;

/** Numbers and byte strings as one message (variable-length numbers, bytes with their length first). */
export function encode(...parts: readonly (number | Uint8Array)[]): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const chunks: Uint8Array[] = [];
  let size = 0;
  const flush = (): void => {
    if (out.length > 0) chunks.push(Uint8Array.from(out.splice(0)));
  };
  const number = (n: number): void => {
    let rest = n;
    while (rest > 127) {
      out.push(128 | (rest & 127));
      rest = Math.floor(rest / 128);
    }
    out.push(rest);
  };
  for (const part of parts) {
    if (typeof part === "number") number(part);
    else {
      number(part.length);
      flush();
      chunks.push(part);
    }
  }
  flush();
  for (const chunk of chunks) size += chunk.length;
  const message = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    message.set(chunk, at);
    at += chunk.length;
  }
  return message;
}

/** Reads a message part by part. Throws on one that ends too early. */
export interface Reader {
  number(): number;
  bytes(): Uint8Array;
  readonly done: boolean;
}

/** Read what {@link encode} wrote. */
export function reader(message: Uint8Array): Reader {
  let at = 0;
  const number = (): number => {
    let [value, scale] = [0, 1];
    for (;;) {
      const byte = message[at++];
      if (byte === undefined || scale > 2 ** 49) throw new Error("A room message ended too early.");
      value += (byte & 127) * scale;
      if (byte < 128) return value;
      scale *= 128;
    }
  };
  return {
    number,
    bytes() {
      const length = number();
      if (at + length > message.length) throw new Error("A room message ended too early.");
      at += length;
      return message.slice(at - length, at);
    },
    get done() {
      return at >= message.length;
    },
  };
}
