/** What one model did when it was asked. */
export type Attempt =
  | { readonly kind: "answer"; readonly response: Response }
  | {
      readonly kind: "refused";
      /** `null`: no answer came at all. */
      readonly status: number | null;
      readonly detail: string;
      readonly retryAfter: string | null;
    };

/** How long a model that was slow or busy is not asked first. */
const REST_MS = 60_000;

/** The first event with data in it: what comes before (`: OPENROUTER PROCESSING`) only keeps the line open. */
const FIRST_EVENT = /^data:[ \t]*(.+)$/m;

const isError = (data: string): boolean => {
  try {
    const event: unknown = JSON.parse(data);
    return typeof event === "object" && event !== null && "error" in event && !!event.error;
  } catch {
    return false;
  }
};

/** What was read already, and then the rest. */
function joined(
  read: readonly Uint8Array[],
  reader: ReadableStreamDefaultReader<Uint8Array>,
): ReadableStream<Uint8Array> {
  const waiting = [...read];
  return new ReadableStream({
    async pull(controller) {
      const part = waiting.shift() ?? (await reader.read()).value;
      if (part) controller.enqueue(part);
      else controller.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/** Ask once. With `patience`, a model that has not begun to answer after that many ms is left alone. */
export async function attempt(
  ask: (signal: AbortSignal) => Promise<Response>,
  signal: AbortSignal,
  patience: number | null,
): Promise<Attempt> {
  const own = new AbortController();
  let slow = false;
  const timer =
    patience === null
      ? undefined
      : setTimeout(() => {
          slow = true;
          own.abort();
        }, patience);
  try {
    const response = await ask(AbortSignal.any([signal, own.signal]));
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 500);
      return {
        kind: "refused",
        status: response.status,
        detail,
        retryAfter: response.headers.get("retry-after"),
      };
    }
    const reader = patience === null ? undefined : response.body?.getReader();
    if (!reader) return { kind: "answer", response };
    const decoder = new TextDecoder();
    const read: Uint8Array[] = [];
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (value) {
        read.push(value);
        text += decoder.decode(value, { stream: true });
      }
      // The line has to be whole before it can be read.
      const first = FIRST_EVENT.exec(text.slice(0, text.lastIndexOf("\n") + 1))?.[1];
      if (first && isError(first)) {
        reader.cancel().catch(() => undefined);
        return { kind: "refused", status: null, detail: first.slice(0, 500), retryAfter: null };
      }
      if (first || done) return { kind: "answer", response: new Response(joined(read, reader)) };
    }
  } catch (error) {
    const detail = slow ? `No answer began within ${patience} ms.` : String(error);
    return { kind: "refused", status: null, detail, retryAfter: null };
  } finally {
    clearTimeout(timer);
  }
}

/** Remembers which models were slow or busy just now, for one proxy. */
export function createRests(clock: () => number): {
  /** The same models; the ones that rest go to the end. */
  order(models: readonly string[]): readonly string[];
  rest(model: string): void;
} {
  const until = new Map<string, number>();
  const rests = (model: string): boolean => (until.get(model) ?? 0) > clock();
  return {
    order: (models) => [...models.filter((m) => !rests(m)), ...models.filter(rests)],
    rest: (model) => void until.set(model, clock() + REST_MS),
  };
}
