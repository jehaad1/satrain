/**
 * Reference AI proxy (Web-standard `Request → Response`, so it runs as a Next.js route handler, a Convex HTTP action,
 * a Cloudflare Worker or Node 20): the ONLY place the OpenRouter key exists. It authenticates the user, enforces a
 * model allow-list, caps tokens, rate-limits per user and streams the upstream SSE back untouched.
 *
 * ```ts
 * // app/api/ai/route.ts (Next.js)
 * export const POST = createAiProxy({
 *   apiKey: () => process.env.OPENROUTER_API_KEY,
 *   authenticate: async (req) => verifyClerkJwt(req.headers.get("authorization")),
 *   allowedModels: ["<model-a>", "<model-b>"],
 * });
 * ```
 */

import { type Attempt, attempt, createRests } from "./patience.ts";

/** The authenticated caller. */
export interface AiCaller {
  readonly userId: string;
}

/** Options of {@link createAiProxy}. */
export interface AiProxyOptions {
  /** Read the key on every request from the server environment; never import it into client code. */
  readonly apiKey: () => string | undefined;
  /** Verify the caller (e.g. a Clerk JWT). Return `null` to refuse. */
  readonly authenticate: (req: Request) => Promise<AiCaller | null> | AiCaller | null;
  /** Models the caller may use (every entry of `model`/`models` must be listed). */
  readonly allowedModels: readonly string[] | ((caller: AiCaller) => readonly string[]);
  /** Per-user sliding window (default 30 requests / minute). */
  readonly rateLimit?: { readonly limit: number; readonly windowMs: number };
  /** Upper bound for `max_tokens` (default 4096). */
  readonly maxTokensCap?: number;
  /** Reject request bodies above this size (default 262144 bytes). */
  readonly maxBodyBytes?: number;
  readonly upstream?: string;
  /**
   * Fields of OpenRouter that your server adds to every request, such as `reasoning` or `provider`. They win over what
   * the browser sent. Not for the fields the proxy looks after itself: `model`, `models`, `messages`, `stream` and
   * `max_tokens` stay as they are.
   *
   * @since 0.1.0
   */
  readonly extraBody?:
    | Readonly<Record<string, unknown>>
    | ((model: string) => Readonly<Record<string, unknown>>);
  /**
   * When a request names several models (`fallbackModels`), go on to the next one if this one has not begun to answer
   * after so many ms. OpenRouter itself goes on when a model is refused, not when it is slow, and free models are often
   * slow. One that was slow or busy is not asked first again for a minute. About 2000 is a good start.
   *
   * @since 0.1.0
   */
  readonly slowAfterMs?: number;
  /** Sent as `HTTP-Referer` / `X-Title` (OpenRouter attribution). */
  readonly appUrl?: string;
  readonly appName?: string;
  /** Called after a request was accepted (metrics, billing); never receives content. */
  readonly onRequest?: (info: {
    readonly userId: string;
    readonly model: string;
    readonly requestId: string | null;
  }) => void;
  /**
   * A model refused, was too slow (`slowAfterMs`) or could not be reached. The browser learns the status and nothing else; `detail` (at most 500
   * characters of the answer) is for the log of your server.
   *
   * @since 0.1.0
   */
  readonly onUpstreamError?: (info: {
    readonly status: number | null;
    readonly detail: string;
    readonly model: string;
    readonly requestId: string | null;
  }) => void;
  readonly fetch?: typeof fetch;
  readonly clock?: () => number;
}

// module-state-ok: immutable allow-list
const FORWARDED = new Set([
  "model",
  "models",
  "messages",
  "tools",
  "tool_choice",
  "stream",
  "stream_options",
  "temperature",
  "max_tokens",
  "response_format",
]);

// module-state-ok: immutable list of what `extraBody` cannot change
const GUARDED = new Set(["model", "models", "messages", "stream", "max_tokens"]);

const json = (
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** The body, or `null` as soon as it is larger than `most`: a length that is not told, or told wrong, is counted. */
async function readBody(req: Request, most: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > most) return null;
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.length;
    if (size > most) {
      reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Create the proxy handler. Refuses everything it does not understand; forwards only whitelisted fields. */
export function createAiProxy(options: AiProxyOptions): (req: Request) => Promise<Response> {
  const clock = options.clock ?? Date.now;
  const limit = options.rateLimit ?? { limit: 30, windowMs: 60_000 };
  // Per-proxy instance state (one handler per deployment), not module state.
  const hits = new Map<string, number[]>();
  const rests = createRests(clock);
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  return async (req) => {
    if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, { allow: "POST" });
    let caller: AiCaller | null = null;
    try {
      caller = await options.authenticate(req);
    } catch {
      // A check that fails is not a pass, and its error is nobody else's business.
    }
    if (!caller) return json(401, { error: "unauthorized" });
    const key = options.apiKey();
    if (!key) return json(500, { error: "not_configured" });

    const { userId } = caller;
    const recentOf = (now: number): number[] =>
      (hits.get(userId) ?? []).filter((t) => now - t < limit.windowMs);
    const limited = (now: number): Response | null => {
      const recent = recentOf(now);
      if (recent.length < limit.limit) return null;
      const retry = Math.max(1, Math.ceil(((recent[0] ?? now) + limit.windowMs - now) / 1000));
      return json(429, { error: "rate_limited" }, { "retry-after": String(retry) });
    };
    const early = limited(clock());
    if (early) return early;

    const text = await readBody(req, options.maxBodyBytes ?? 262_144).catch(() => "");
    if (text === null) return json(413, { error: "too_large" });
    let input: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("not an object");
      input = parsed as Record<string, unknown>; // as-ok: checked to be a plain object above
    } catch {
      return json(400, { error: "bad_request" });
    }
    const allowed = new Set(
      typeof options.allowedModels === "function"
        ? options.allowedModels(caller)
        : options.allowedModels,
    );
    const requested = [input["model"], ...(Array.isArray(input["models"]) ? input["models"] : [])];
    if (
      typeof input["model"] !== "string" ||
      requested.some((m) => typeof m !== "string" || !allowed.has(m))
    )
      return json(403, { error: "model_not_allowed" });
    if (!Array.isArray(input["messages"]) || input["messages"].length === 0)
      return json(400, { error: "bad_request" });

    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input)) if (FORWARDED.has(k)) body[k] = v;
    const model = input["model"];
    body["stream"] = true;
    const cap = options.maxTokensCap ?? 4096;
    body["max_tokens"] =
      typeof body["max_tokens"] === "number" ? Math.min(Math.max(1, body["max_tokens"]), cap) : cap;

    // Asked again: others of the same person came in while this body was read. From here to `set` nothing waits.
    const now = clock();
    const late = limited(now);
    if (late) return late;
    // People who are gone do not stay in memory.
    if (hits.size > 1000)
      for (const [id, times] of hits)
        if (now - (times[times.length - 1] ?? 0) >= limit.windowMs) hits.delete(id);
    hits.set(userId, [...recentOf(now), now]);
    const requestId = req.headers.get("x-satrain-request-id");
    options.onRequest?.({ userId, model, requestId });

    const ask = async (
      name: string,
      models: unknown,
      patience: number | null,
    ): Promise<Attempt> => {
      const extra =
        typeof options.extraBody === "function" ? options.extraBody(name) : options.extraBody;
      const own = Object.entries(extra ?? {}).filter(([k]) => !GUARDED.has(k));
      const result = await attempt(
        (signal) =>
          doFetch(options.upstream ?? "https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${key}`,
              ...(options.appUrl ? { "http-referer": options.appUrl } : {}),
              ...(options.appName ? { "x-title": options.appName } : {}),
            },
            body: JSON.stringify({ ...body, ...Object.fromEntries(own), model: name, models }),
            signal,
          }),
        req.signal,
        patience,
      );
      if (result.kind === "refused" && !req.signal.aborted)
        options.onUpstreamError?.({
          status: result.status,
          detail: result.detail,
          model: name,
          requestId,
        });
      return result;
    };

    let result: Attempt | null = null;
    const names = [...new Set(requested)].filter((m) => typeof m === "string");
    if (options.slowAfterMs === undefined || names.length < 2)
      result = await ask(model, body["models"], null);
    else {
      const order = rests.order(names);
      for (const [i, name] of order.entries()) {
        // The last one has all the time it needs.
        result = await ask(name, undefined, i < order.length - 1 ? options.slowAfterMs : null);
        if (result.kind === "answer" || req.signal.aborted) break;
        // What is wrong with one request says nothing about the model.
        if (result.status === null || result.status === 429 || result.status >= 500)
          rests.rest(name);
      }
    }
    if (!result || (result.kind === "refused" && result.status === null))
      return json(502, { error: "upstream_unreachable" });
    if (result.kind === "refused") {
      // The client's token was fine: an upstream 401/403 is OUR configuration problem, never the user's.
      const status = result.status === 401 || result.status === 403 ? 502 : (result.status ?? 502);
      const headers = result.retryAfter ? { "retry-after": result.retryAfter } : undefined;
      return json(status, { error: "upstream_error" }, headers);
    }
    return new Response(result.response.body, {
      status: 200,
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  };
}
