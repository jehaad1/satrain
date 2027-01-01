import "@satrain/styles/satrain.css";
import {
  colorFor,
  type PresenceRecord,
  type PresenceTransport,
  transportPresence,
} from "@satrain/collab";
import {
  build,
  type Comment,
  type CommentStore,
  createContentEngine,
  createMemoryCommentStore,
  type OtSync,
  openOtSync,
  type PresenceAdapter,
  type Thread,
} from "@satrain/core";
import { createMemoryAuthority } from "@satrain/core/engine";
import { CommentsPanel, Editor } from "@satrain/react";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type Look, useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

/** Two people at one document, side by side. `?none` begins without their comments. */
const NONE = new URLSearchParams(location.search).has("none");

const engine = createContentEngine({ preset: "blocks" });
const { doc, h, p, tasks, text, marks } = build;
const on = (id: string, words: string) =>
  NONE ? text(words) : text(words, { type: "comment", attrs: { threadId: id } });
const SEED = engine.load(
  doc(
    h(1, text(say("Two days in Jeddah", "يومان في جدة"))),
    p(
      text(say("We take ", "نركب ")),
      on("train", say("the early train", "القطار المبكر")),
      text(
        say(
          " on Friday and walk through the old town before it gets hot.",
          " يوم الجمعة ونمشي في البلد قبل الحر.",
        ),
      ),
    ),
    p(text(say("العشاء في البلد الساعة 8:30 مساء.", "Dinner in the old town at 8:30 PM."))),
    tasks(
      [true, text(say("Two rooms, one night", "غرفتان، ليلة واحدة"))],
      [false, on("boat", say("Ask about the boat", "السؤال عن القارب"))],
      [false, text(say("Sun cream, hats, a good book", "واقي شمس وقبعات وكتاب جيد"))],
    ),
    p(
      text(say("On Saturday nobody has to be anywhere", "يوم السبت بلا مواعيد"), marks.bold()),
      text(say(". The beach is ten minutes away.", ". البحر على بعد عشر دقائق.")),
    ),
  ),
).json;

/** The "server": one authoritative step log, one comment store, one presence channel shared by both clients. */
const authority = createMemoryAuthority(engine.compiled.schema, SEED);
const records = new Map<string, PresenceRecord>();
const watchers = new Set<(r: readonly PresenceRecord[]) => void>();
const presenceTransport: PresenceTransport = {
  publish(record) {
    records.set(record.userId, record);
    for (const w of watchers) w([...records.values()]);
  },
  watch(cb) {
    watchers.add(cb);
    cb([...records.values()]);
    return () => watchers.delete(cb);
  },
  leave(id) {
    records.delete(id);
    for (const w of watchers) w([...records.values()]);
  },
};
// One shared thread list: both users see the same threads, each acts as themselves.
const ADA = { id: "ada", name: say("Ada", "آدا") } as const;
const BOB = { id: "bob", name: say("Bob", "بوب") } as const;
const minutes = (ago: number): number => Date.now() - ago * 60_000;
const said = (
  id: string,
  author: typeof ADA | typeof BOB,
  words: string,
  ago: number,
): Comment => ({
  id,
  authorId: author.id,
  author,
  body: doc(p(text(words))),
  createdAt: minutes(ago),
});
const thread = (id: string, quote: string, ...comments: readonly Comment[]): Thread => ({
  id,
  anchor: { kind: "text", blockId: "", quote },
  comments,
  resolved: false,
  createdAt: comments[0]?.createdAt ?? Date.now(),
});
const THREADS = [
  thread(
    "train",
    say("the early train", "القطار المبكر"),
    said("c1", ADA, say("Is 7:10 too early for you?", "هل 7:10 مبكر عليك؟"), 26),
    said(
      "c2",
      BOB,
      say("It is, but it is the only one with seats together.", "نعم، لكنه الوحيد بمقاعد متجاورة."),
      18,
    ),
  ),
  thread(
    "boat",
    say("Ask about the boat", "السؤال عن القارب"),
    said("c3", BOB, say("I called. They go out at 5:00 PM.", "اتصلت بهم. يبحرون 5:00 مساء."), 9),
  ),
];
/** Who acts just now: the store reads it at the moment something is written. */
let acting: typeof ADA | typeof BOB = ADA;
const shared = createMemoryCommentStore({
  get user() {
    return acting;
  },
  ...(NONE ? {} : { threads: THREADS }),
});
/** The one list, in the hands of one person: what they write is theirs, and only that can they change or delete. */
const inTheHandsOf = (user: typeof ADA | typeof BOB): CommentStore => {
  const as =
    <A extends readonly unknown[], R>(act: (...args: A) => R) =>
    (...args: A): R => {
      acting = user;
      return act(...args);
    };
  const { can, create, reply, edit, resolve, react } = shared;
  return {
    threads: shared.threads,
    can: as(can),
    create: as(create),
    reply: as(reply),
    edit: as(edit),
    delete: as(shared.delete),
    resolve: as(resolve),
    ...(react ? { react: as(react) } : {}),
  };
};
const COMMENTS = { ada: inTheHandsOf(ADA), bob: inTheHandsOf(BOB) } as const;

const USERS = [ADA, BOB] as const;

function Client({
  user,
  offline,
  look,
}: {
  look: Look;
  user: (typeof USERS)[number];
  offline: boolean;
}): React.JSX.Element | null {
  const net = useRef({ offline });
  net.current.offline = offline;
  const [sync, setSync] = useState<OtSync | null>(null);
  const [presence, setPresence] = useState<PresenceAdapter | null>(null);
  useEffect(() => {
    let alive = true;
    const gate = {
      ...authority,
      submit: (...a: Parameters<typeof authority.submit>) =>
        net.current.offline ? Promise.reject(new Error("offline")) : authority.submit(...a),
      pull: (...a: Parameters<typeof authority.pull>) =>
        net.current.offline ? Promise.reject(new Error("offline")) : authority.pull(...a),
    };
    void openOtSync({
      transport: gate,
      clientId: `${user.id}-${Math.random().toString(36).slice(2, 6)}`,
      user,
      retryMs: { min: 200, max: 1000 },
    }).then((s) => {
      if (!alive) return;
      setSync(s);
      setPresence(transportPresence({ transport: presenceTransport, user, throttleMs: 100 }));
    });
    return () => {
      alive = false;
    };
  }, [user]);
  if (!sync || !presence) return null;
  // The adapter is extended with presence so the editor draws the other person's caret.
  const withPresence: OtSync = Object.assign(Object.create(Object.getPrototypeOf(sync)), sync, {
    presence,
  });
  return (
    <section className="pg-doc" aria-label={user.name} data-client={user.id}>
      <h2>{user.name}</h2>
      <Editor
        preset="blocks"
        user={user}
        sync={withPresence}
        comments={COMMENTS[user.id]}
        statusBar
        theme={look.theme}
        locale={look.locale}
        onReady={(editor) => {
          if (new URLSearchParams(location.search).has("diagnostics")) {
            window.__satrain = { ...window.__satrain, [user.id]: editor };
          }
        }}
      >
        <CommentsPanel
          label={say(`Comments, ${user.name}`, `التعليقات، ${user.name}`)}
          users={(id) => {
            const user = USERS.find((u) => u.id === id);
            return user && { ...user, color: colorFor(id) };
          }}
        />
      </Editor>
    </section>
  );
}

function App(): React.JSX.Element {
  const look = useLook();
  const [offlineBob, setOfflineBob] = useState(false);
  return (
    <Page
      title={say("Two people", "شخصان")}
      look={look}
      controls={
        <button
          type="button"
          role="switch"
          className="satrain-btn pg-switch"
          aria-checked={offlineBob}
          onClick={() => setOfflineBob(!offlineBob)}
        >
          {say("Bob is offline", "بوب غير متصل")}
        </button>
      }
    >
      <div className="pg-pair">
        <Client user={ADA} offline={false} look={look} />
        <Client user={BOB} offline={offlineBob} look={look} />
      </div>
    </Page>
  );
}

// Test/debug hook: the shared server state.
(window as unknown as { __collab?: unknown }).__collab = { authority, records };

const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
