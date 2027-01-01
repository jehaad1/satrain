/** Settings of a line to a room server. */
export interface LineOptions {
  /** Address of the room, asked for before every try (a fresh token goes into it). */
  readonly address: () => string | Promise<string>;
  readonly WebSocket: typeof WebSocket;
  /** First and longest pause between tries, ms. */
  readonly retryMs: { readonly min: number; readonly max: number };
  readonly onOpen: () => void;
  readonly onMessage: (message: Uint8Array) => void;
  /** The line is down. `denied` = the server refused this person: no more tries. */
  readonly onClose: (denied: string | null) => void;
  /** Nothing was heard for a while: ask the other side to say something. */
  readonly onQuiet: () => void;
}

/** A WebSocket that comes back by itself. */
export interface Line {
  readonly open: boolean;
  send(message: Uint8Array<ArrayBuffer>): void;
  close(): void;
}

/** Close codes that mean "you may not": policy violation, and the usual 4401 / 4403. */
// module-state-ok: immutable set
const REFUSED: ReadonlySet<number> = new Set([1008, 4401, 4403]);
const LOOK_EVERY = 5000;
const QUIET = 15_000;
const DEAD = 30_000;

/**
 * Keep a line to the server: try again with growing pauses, at once when the network or the page comes back, and give
 * up a line that has gone silent (a laptop that slept, a proxy that forgot it) instead of trusting it.
 */
export function openLine(o: LineOptions): Line {
  let socket: WebSocket | null = null;
  let open = false;
  let closed = false;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heard = 0;
  let looked = 0;

  const drop = (denied: string | null): void => {
    const was = socket;
    socket = null;
    open = false;
    if (was) {
      was.onopen = was.onmessage = was.onclose = was.onerror = null;
      try {
        was.close();
      } catch {
        // already closed
      }
    }
    if (closed) return;
    if (denied !== null) closed = true;
    o.onClose(denied);
    if (closed) return;
    const pause = Math.min(o.retryMs.max, o.retryMs.min * 1.6 ** tries++);
    clearTimeout(retry);
    retry = setTimeout(connect, pause * (0.7 + Math.random() * 0.6)); // not everyone at once after a restart
  };

  const connect = (): void => {
    clearTimeout(retry);
    if (closed || socket) return;
    Promise.resolve()
      .then(o.address)
      .then((address) => {
        if (closed || socket) return;
        const next = new o.WebSocket(address);
        socket = next;
        next.binaryType = "arraybuffer";
        next.onopen = () => {
          tries = 0;
          open = true;
          heard = looked = Date.now();
          o.onOpen();
        };
        next.onmessage = (event: MessageEvent<unknown>) => {
          heard = Date.now();
          if (event.data instanceof ArrayBuffer) o.onMessage(new Uint8Array(event.data));
        };
        next.onclose = (event) => drop(REFUSED.has(event.code) ? event.reason || "denied" : null);
        next.onerror = () => undefined; // `close` follows
      })
      .catch(() => drop(null));
  };

  /** Now is a good moment: the network came back, or the person looks at the page again. */
  const hurry = (): void => {
    if (closed) return;
    if (open) {
      look();
      return;
    }
    if (socket) return;
    tries = 0;
    connect();
  };
  const look = (): void => {
    if (!open) return;
    const now = Date.now();
    // After a sleep nothing was heard because nothing ran: ask, and judge at the next look.
    if (now - looked > QUIET) heard = Math.max(heard, now - QUIET);
    looked = now;
    if (now - heard >= DEAD) drop(null);
    else if (now - heard >= QUIET) o.onQuiet();
  };
  const timer = setInterval(look, LOOK_EVERY);
  const onSeen = (): void => {
    if (globalThis.document?.visibilityState === "visible") hurry();
  };
  globalThis.addEventListener?.("online", hurry);
  globalThis.document?.addEventListener("visibilitychange", onSeen);
  connect();

  return {
    get open() {
      return open;
    },
    send(message) {
      if (open) socket?.send(message);
    },
    close() {
      if (closed && !socket) return;
      closed = true;
      clearTimeout(retry);
      clearInterval(timer);
      globalThis.removeEventListener?.("online", hurry);
      globalThis.document?.removeEventListener("visibilitychange", onSeen);
      drop(null);
    },
  };
}
