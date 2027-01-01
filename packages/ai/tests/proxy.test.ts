import { describe, expect, it } from "vitest";
import { createAiProxy } from "../src/server.ts";
import { chunk, DONE, finish, KEEPALIVE, mockFetch, sseResponse } from "./mock-sse.ts";

const SECRET = "sk-or-v1-SECRET";
function setup(over: Record<string, unknown> = {}) {
  const up = mockFetch(() => sseResponse(chunk({ content: "hi" }) + finish("stop") + DONE));
  let now = 1_000;
  const used: unknown[] = [];
  const handler = createAiProxy({
    apiKey: () => SECRET,
    authenticate: (req) =>
      req.headers.get("authorization") === "Bearer good" ? { userId: "u1" } : null,
    allowedModels: ["m/a", "m/b"],
    fetch: up.fetch,
    clock: () => now,
    rateLimit: { limit: 2, windowMs: 60_000 },
    onRequest: (i) => used.push(i),
    ...over,
  });
  const call = (
    body: unknown,
    headers: Record<string, string> = { authorization: "Bearer good" },
    method = "POST",
  ) =>
    handler(
      new Request("https://app.test/api/ai", {
        method,
        headers,
        body: method === "POST" ? JSON.stringify(body) : null,
      }),
    );
  return { call, up, used, tick: (ms: number) => (now += ms) };
}
const ok = { model: "m/a", messages: [{ role: "user", content: "x" }] };

describe("EC-AI AI proxy", () => {
  it("EC-AIX-07 injects the key server-side, strips client auth, forwards only whitelisted fields, streams SSE back", async () => {
    const s = setup();
    const res = await s.call(
      { ...ok, usage: { evil: 1 }, provider: { order: ["x"] }, stream: false, max_tokens: 999_999 },
      { authorization: "Bearer good", "x-satrain-request-id": "r9" },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(await res.text()).toContain("hi");
    const sent = s.up.calls[0];
    expect(((sent?.init.headers ?? {}) as Record<string, string>)["authorization"]).toBe(
      `Bearer ${SECRET}`,
    );
    expect(Object.keys(sent?.body ?? {}).sort()).toEqual([
      "max_tokens",
      "messages",
      "model",
      "stream",
    ]);
    expect(sent?.body["stream"]).toBe(true);
    expect(sent?.body["max_tokens"]).toBe(4096);
    expect(s.used).toEqual([{ userId: "u1", model: "m/a", requestId: "r9" }]);
  });

  it("the secret never appears in any response", async () => {
    const s = setup();
    for (const r of [
      await s.call(ok),
      await s.call(ok, {}),
      await s.call({ model: "evil/x", messages: [1] }),
    ]) {
      expect(await r.text()).not.toContain(SECRET);
    }
  });

  it("EC-AIX-08 refuses: unauthenticated 401, wrong method 405, model not allowed 403 (incl. fallbacks), bad body 400, too large 413", async () => {
    const s = setup({ maxBodyBytes: 500 });
    expect((await s.call(ok, {})).status).toBe(401);
    expect((await s.call(ok, { authorization: "Bearer good" }, "GET")).status).toBe(405);
    expect((await s.call({ ...ok, model: "m/evil" })).status).toBe(403);
    expect((await s.call({ ...ok, models: ["m/a", "m/evil"] })).status).toBe(403);
    expect((await s.call({ model: "m/a" })).status).toBe(400);
    expect(
      (await s.call({ ...ok, messages: [{ role: "user", content: "y".repeat(2000) }] })).status,
    ).toBe(413);
    expect(s.up.calls).toHaveLength(0);
  });

  it("EC-AIX-09 rate limit per user with Retry-After; the window slides", async () => {
    const s = setup();
    expect((await s.call(ok)).status).toBe(200);
    expect((await s.call(ok)).status).toBe(200);
    const limited = await s.call(ok);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    s.tick(61_000);
    expect((await s.call(ok)).status).toBe(200);
  });

  it("EC-AIX-37 many requests at once count like the same ones in a row", async () => {
    const s = setup();
    const all = await Promise.all(Array.from({ length: 20 }, () => s.call(ok)));
    expect(all.filter((r) => r.status === 200)).toHaveLength(2);
    expect(all.filter((r) => r.status === 429)).toHaveLength(18);
    expect(s.up.calls).toHaveLength(2);
    expect((await s.call(ok)).status).toBe(429);
  });

  it("EC-AIX-37 a body without a length is not read further than the limit", async () => {
    const up = mockFetch(() => sseResponse(DONE));
    const handler = createAiProxy({
      apiKey: () => SECRET,
      authenticate: () => ({ userId: "u1" }),
      allowedModels: ["m/a"],
      maxBodyBytes: 10_000,
      fetch: up.fetch,
    });
    let given = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        given += 1000;
        if (given > 1_000_000) controller.close();
        else controller.enqueue(new Uint8Array(1000).fill(32));
      },
    });
    const init = { method: "POST", body, duplex: "half" } as RequestInit; // as-ok: Node asks for `duplex`
    expect((await handler(new Request("https://app.test/api/ai", init))).status).toBe(413);
    expect(given).toBeLessThan(20_000);
    expect(up.calls).toHaveLength(0);
  });

  it("upstream auth problems are OUR error (502), 429/402 pass through, unreachable is 502, unconfigured key is 500", async () => {
    for (const [status, expected] of [
      [401, 502],
      [403, 502],
      [429, 429],
      [402, 402],
      [500, 500],
    ] as const) {
      const s = setup({ fetch: mockFetch(() => new Response("x", { status })).fetch });
      expect((await s.call(ok)).status).toBe(expected);
    }
    expect(
      (await setup({ fetch: (() => Promise.reject(new Error("down"))) as typeof fetch }).call(ok))
        .status,
    ).toBe(502);
    expect((await setup({ apiKey: () => undefined }).call(ok)).status).toBe(500);
  });

  it("EC-AIX-40 your server can add fields of OpenRouter, and not undo what the proxy looks after", async () => {
    const s = setup({
      extraBody: (model: string) => ({
        reasoning: { enabled: model !== "m/a" },
        provider: { data_collection: "deny" },
        temperature: 0.1,
        model: "evil/x",
        models: ["evil/x"],
        messages: [],
        stream: false,
        max_tokens: 1e9,
      }),
    });
    await s.call({ ...ok, temperature: 0.9, reasoning: { enabled: true } });
    expect(s.up.calls[0]?.body).toEqual({
      ...ok,
      reasoning: { enabled: false },
      provider: { data_collection: "deny" },
      temperature: 0.1,
      stream: true,
      max_tokens: 4096,
    });
  });

  it("EC-AIX-41 your server learns why OpenRouter refused; the browser does not", async () => {
    const seen: unknown[] = [];
    const onUpstreamError = (info: unknown) => seen.push(info);
    const why = "Reasoning is mandatory for this endpoint";
    const refused = setup({
      onUpstreamError,
      fetch: mockFetch(() => new Response(why.padEnd(2000, "."), { status: 400 })).fetch,
    });
    const answer = await refused.call(ok, {
      authorization: "Bearer good",
      "x-satrain-request-id": "r1",
    });
    expect(answer.status).toBe(400);
    expect(await answer.text()).toBe('{"error":"upstream_error"}');
    const down = (() => Promise.reject(new Error("down"))) as typeof fetch;
    await setup({ onUpstreamError, fetch: down }).call(ok);
    expect(seen).toEqual([
      { status: 400, detail: why.padEnd(500, "."), model: "m/a", requestId: "r1" },
      { status: null, detail: "Error: down", model: "m/a", requestId: null },
    ]);
  });

  describe("EC-AIX-48 several models, and one that lets people wait", () => {
    const both = { ...ok, models: ["m/a", "m/b"] };
    const answer = (words: string) =>
      sseResponse(chunk({ content: words }) + finish("stop") + DONE);
    /** `how` says what each model does; the answer names who was asked, in order. */
    function two(how: (model: string, signal: AbortSignal) => Response | Promise<Response>) {
      const asked: string[] = [];
      const seen: unknown[] = [];
      const s = setup({
        slowAfterMs: 40,
        rateLimit: { limit: 99, windowMs: 60_000 },
        extraBody: (m: string) => ({ reasoning: { for: m } }),
        onUpstreamError: (x: { model: string; status: number | null }) =>
          seen.push([x.model, x.status]),
        fetch: (async (_url: unknown, init: RequestInit) => {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          expect(body["models"]).toBeUndefined();
          expect(body["reasoning"]).toEqual({ for: body["model"] });
          asked.push(String(body["model"]));
          return how(String(body["model"]), init.signal as AbortSignal);
        }) as typeof fetch,
      });
      return { ...s, asked, seen };
    }

    it("goes on when nothing began in time, and lets the slow one rest for a minute", async () => {
      let closed = false;
      const s = two((model, signal) => {
        if (model === "m/b") return answer("from b");
        // The line is open and says nothing, as OpenRouter does while a request waits.
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode(": OPENROUTER PROCESSING\n\n"));
            signal.addEventListener("abort", () => {
              closed = true;
              c.error(new Error("aborted"));
            });
          },
        });
        return new Response(body);
      });
      expect(await (await s.call(both)).text()).toContain("from b");
      expect(closed).toBe(true);
      expect(s.seen).toEqual([["m/a", null]]);
      await s.call(both);
      expect(s.asked).toEqual(["m/a", "m/b", "m/b"]);
      s.tick(61_000);
      await s.call(both);
      expect(s.asked.slice(3)).toEqual(["m/a", "m/b"]);
    });

    it("goes on when the first one is busy, also when it says so inside the stream", async () => {
      for (const busy of [
        () => new Response("busy", { status: 429 }),
        () => sseResponse(`data: ${JSON.stringify({ error: { code: 429 } })}\n\n`),
        () => Promise.reject(new Error("down")),
      ]) {
        const s = two((model) => (model === "m/a" ? busy() : answer("from b")));
        const res = await s.call(both);
        expect(res.status).toBe(200);
        expect(await res.text()).toContain("from b");
      }
    });

    it("loses nothing of an answer that came in time, waits for the last one, and tells when none can", async () => {
      const whole = chunk({ content: "مرحبا" }) + chunk({ content: " بك" }) + finish("stop") + DONE;
      const quick = two(() => sseResponse(KEEPALIVE + whole, 3));
      expect(await (await quick.call(both)).text()).toBe(KEEPALIVE + whole);
      expect(quick.asked).toEqual(["m/a"]);

      const late = two(async (model) => {
        if (model === "m/a") return new Response("busy", { status: 503 });
        await new Promise((done) => setTimeout(done, 90));
        return answer("late, but here");
      });
      expect(await (await late.call(both)).text()).toContain("late, but here");

      const none = two(
        () => new Response("busy", { status: 429, headers: { "retry-after": "7" } }),
      );
      const res = await none.call(both);
      expect([res.status, res.headers.get("retry-after")]).toEqual([429, "7"]);
    });
  });
});
