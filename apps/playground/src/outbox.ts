import {
  type ChatMessage,
  createOutbox,
  indexedDbKeyValue,
  type JSONObject,
  webOutboxCoordinator,
} from "@satrain/core";
import { LOCALE, THEME } from "./address.ts";
import { say } from "./words.ts";

/**
 * Two-tab outbox demo for the e2e (`docs/internals/edge-cases.md` EC-CHT-21): the "host" is `localStorage["sent"]` (shared by the tabs), so a
 * test can count deliveries. `?offline` keeps `send` rejecting until `window.__tab.allow()` is called.
 */
const params = new URLSearchParams(location.search);
let allowed = !params.has("offline");
const coordinator = webOutboxCoordinator("demo");
const outbox = createOutbox({
  store: indexedDbKeyValue({ name: "satrain-outbox-demo" }),
  key: "demo",
  baseDelayMs: 50,
  maxDelayMs: 100,
  ...(coordinator ? { coordinator } : {}),
  send: async (m) => {
    if (!allowed) throw new Error("offline");
    const sent = JSON.parse(localStorage.getItem("sent") ?? "[]") as string[];
    localStorage.setItem("sent", JSON.stringify([...sent, m.idempotencyKey]));
  },
});

document.documentElement.lang = LOCALE;
document.documentElement.dir = LOCALE === "ar" ? "rtl" : "ltr";
if (THEME && THEME !== "system") document.body.style.colorScheme = THEME;
document.title = say("Outbox", "صندوق الإرسال");
const title = document.getElementById("title");
if (title) title.textContent = document.title;
const list = document.getElementById("queue");
if (list) list.dataset["empty"] = say("Everything has been sent.", "تم إرسال كل شيء.");
const STATES = {
  queued: say("Waiting", "في الانتظار"),
  sending: say("Sending", "جاري الإرسال"),
  failed: say("Not sent", "لم يتم الإرسال"),
} as const;
const render = (): void => {
  if (!list) return;
  list.replaceChildren(
    ...outbox.items.getSnapshot().map((item) => {
      const li = document.createElement("li");
      li.dataset["id"] = item.id;
      const state = document.createElement("span");
      state.textContent = STATES[item.status];
      li.append(item.message.text, state);
      return li;
    }),
  );
};
outbox.items.subscribe(render);
render();

const message = (text: string): ChatMessage => ({
  json: { type: "doc", content: [{ type: "paragraph" }] } as JSONObject,
  markdown: text,
  text,
  attachments: [],
  mentions: [],
  idempotencyKey: text,
});

declare global {
  interface Window {
    __tab?: {
      enqueue(text: string): Promise<void>;
      allow(): Promise<void>;
      ids(): string[];
    };
  }
}
window.__tab = {
  enqueue: (text) => outbox.enqueue(message(text)),
  allow: () => {
    allowed = true;
    return outbox.flush();
  },
  ids: () => outbox.items.getSnapshot().map((i) => i.id),
};
