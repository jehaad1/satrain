import "@satrain/styles/satrain.css";
import type { ChatMessage, JSONObject, Transport, Uploader } from "@satrain/core";
import { build, memoryKeyValue } from "@satrain/core";
import { ChatComposer, Content } from "@satrain/react";
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page, Readout } from "./page.tsx";
import { say } from "./words.ts";

/**
 * A conversation: static `<Content>` messages (no editor per message) above one composer. `?fail=1` makes the first
 * send fail, `?locale=ar` is in Arabic, `?theme=dark`, `?mod` forces ⌘/Ctrl+Enter, `?limit=60` allows that many letters.
 */
const params = new URLSearchParams(location.search);

const uploader: Uploader = {
  sign: async (meta) => ({
    url: `https://upload.example/${meta.key}`,
    publicUrl: `https://cdn.example/${meta.key}`,
  }),
};
const transport: Transport = async () => {
  await new Promise((r) => setTimeout(r, 150));
  return { status: 200 };
};

interface Sent {
  readonly key: string;
  readonly by: string;
  readonly at: string;
  readonly json: JSONObject;
  readonly files: number;
  readonly mine?: boolean;
}

const { doc, p, ul, text, marks } = build;
const [SARA, OMAR, YOU] = [say("Sara", "سارة"), say("Omar", "عمر"), say("You", "أنت")];
const at = (clock: string, afternoon = false): string =>
  `${clock} ${afternoon ? say("PM", "م") : say("AM", "ص")}`;
const EARLIER: readonly Sent[] = [
  {
    key: "1",
    by: SARA,
    at: at("9:41"),
    files: 0,
    json: doc(
      p(
        text(say("The menu is back from the printer. ", "عادت القائمة من المطبعة. ")),
        text(say("The paper is lovely", "الورق جميل جدا"), marks.bold()),
        text(say(", the green is a little dark.", "، والأخضر داكن قليلا.")),
      ),
    ),
  },
  {
    key: "2",
    by: OMAR,
    at: at("9:43"),
    files: 0,
    json: doc(
      p(text(say("Can we still change it? I would take out:", "هل يمكن تعديلها؟ أقترح حذف:"))),
      ul(
        [p(text(say("the second soup", "الشوربة الثانية")))],
        [p(text(say("the price of the tea, it is a gift", "سعر الشاي، فهو ضيافة")))],
      ),
    ),
  },
  {
    key: "3",
    by: YOU,
    at: at("9:46"),
    files: 0,
    json: doc(
      p(
        text(
          say(
            "Until noon, yes. I will send the new file and ask for two copies first.",
            "نعم، حتى الظهر. سأرسل الملف الجديد وأطلب نسختين أولا.",
          ),
        ),
      ),
    ),
  },
  {
    key: "4",
    by: SARA,
    at: at("9:47"),
    files: 0,
    json: doc(
      p(
        text(say("Perfect. The green we chose is ", "ممتاز. الأخضر الذي اخترناه هو ")),
        text("#2f7d5b", marks.code()),
        text(say(", the same as on the door.", "، مثل لون الباب.")),
      ),
    ),
  },
];
const clock = (): string => {
  const now = new Date();
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return at(`${now.getHours() % 12 || 12}:${minutes}`, now.getHours() >= 12);
};
const attached = (count: number): string =>
  say(
    count === 1 ? "1 file" : `${count} files`,
    count === 1 ? "ملف واحد" : count === 2 ? "ملفان" : `${count} ملفات`,
  );

function App(): React.JSX.Element {
  const look = useLook("light");
  const [messages, setMessages] = useState(EARLIER);
  const [calls, setCalls] = useState(0);
  const [typing, setTyping] = useState<readonly boolean[]>([]);
  const drafts = useMemo(() => memoryKeyValue(), []);
  const failFirst = params.get("fail") !== null;
  const limit = Number(params.get("limit") ?? 0);
  return (
    <Page title={say("Sara and Omar", "سارة وعمر")} look={look} fill>
      <div className="pg-talk">
        <ul className="pg-list pg-messages" aria-label={say("Messages", "الرسائل")}>
          {messages.map((m) => (
            <li key={m.key}>
              <span className="pg-face" aria-hidden="true">
                {m.by.slice(0, 1)}
              </span>
              <div className="pg-who">
                {m.by} <time>{m.at}</time>
              </div>
              <div className="pg-said" {...(m.mine ? { "data-testid": "message" } : {})}>
                <Content content={m.json} theme={look.theme} />
                {m.files > 0 ? <small>{attached(m.files)}</small> : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="pg-write">
        <ChatComposer
          locale={look.locale}
          theme={look.theme}
          autoFocus
          uploader={uploader}
          transport={transport}
          draft={{ key: "conversation-1", store: drafts, debounceMs: 100 }}
          limits={{ ...(limit > 0 ? { characters: limit } : {}), attachments: 3 }}
          onTypingChange={(t) => setTyping((x) => [...x, t])}
          {...(params.get("mod") !== null ? { submitOn: "mod-enter" as const } : {})}
          onSubmit={async (m: ChatMessage) => {
            setCalls((c) => c + 1);
            await new Promise((r) => setTimeout(r, 50));
            if (failFirst && calls === 0)
              throw new Error(say("Network unreachable", "لا يوجد اتصال"));
            setMessages((x) => [
              ...x,
              {
                key: m.idempotencyKey,
                by: YOU,
                at: clock(),
                json: m.json,
                files: m.attachments.length,
                mine: true,
              },
            ]);
          }}
        />
      </div>
      <Readout label="Send calls">{calls}</Readout>
      <Readout label="Typing events">{typing.map(String).join(",")}</Readout>
    </Page>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
