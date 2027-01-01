import "@satrain/styles/satrain.css";
import { useRoom, yjsCommentStore } from "@satrain/collab";
import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { CommentsPanel, Editor } from "@satrain/react";
import { useMemo } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

/**
 * One document for everyone who opens the same `?room`. Open it in two tabs, or start `apps/examples/collab-server`
 * and add `&url=ws://localhost:1234/rooms`. `?user=Sara&color=%231971c2` says who you are, `&locale=ar` is in Arabic.
 * Without `?room` it is the room of the demo: two people have commented there, and their comments stand beside the page.
 */
const query = new URLSearchParams(location.search);
const NAMES = [
  say("Sara", "سارة"),
  say("Omar", "عمر"),
  say("Lina", "لينا"),
  say("Yusuf", "يوسف"),
  say("Mona", "منى"),
  say("Adam", "آدم"),
];
const COLORS = ["#0174e0", "#d1328e", "#08873e", "#687690", "#815ae5", "#0b8282"];

function me(): { id: string; name: string; color: string } {
  const pick = Math.floor(Math.random() * NAMES.length);
  const name = query.get("user") ?? NAMES[pick] ?? "Guest";
  return {
    id: query.get("id") ?? `${name}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    color: query.get("color") ?? COLORS[pick] ?? "#0174e0",
  };
}

const { doc, h, p, text, tasks, quote } = build;
const words = say(
  "The first week is for the people who already know us: they get a letter, a small gift and an evening of their own. ",
  "الأسبوع الأول لمن يعرفنا من قبل: تصلهم رسالة وهدية صغيرة، ولهم أمسية خاصة بهم. ",
);
function start(): JSONObject {
  const blocks = Number(query.get("blocks") ?? 0);
  return doc(
    h(1, text(say("Launch plan", "خطة الافتتاح"))),
    p(
      text(
        say(
          "Everyone writes here at the same time. The review is on Thursday.",
          "نكتب هنا جميعا في الوقت نفسه. المراجعة يوم الخميس.",
        ),
      ),
    ),
    p(
      text(
        say(
          "مرحبا، النص العربي جاهز، ونراجعه معا يوم الخميس.",
          "Hello all, the English text is ready as well.",
        ),
      ),
    ),
    tasks(
      [true, text(say("Write the draft", "كتابة المسودة"))],
      [false, text(say("Ask Omar for the numbers", "طلب الأرقام من عمر"))],
      [false, text(say("Send it to the team", "إرسالها إلى الفريق"))],
    ),
    quote(p(text(say("Small steps, every day.", "خطوات صغيرة كل يوم.")))),
    p(text(words)),
    ...Array.from({ length: blocks }, (_, i) => p(text(`${i + 1}. ${words}`))),
  );
}

const TALK = [
  {
    on: say("Thursday", "الخميس"),
    from: { id: "lina", name: say("Lina", "لينا"), color: "#08873e" },
    says: say(
      "Can we start at 10:00? I have the printer at 11:30.",
      "هل نبدأ 10:00؟ عندي موعد المطبعة 11:30.",
    ),
    answer: {
      from: { id: "omar", name: say("Omar", "عمر"), color: "#d1328e" },
      says: say("10:00 is fine. I will bring the numbers.", "10:00 مناسب. سأحضر الأرقام معي."),
    },
  },
  {
    on: say("a small gift", "هدية صغيرة"),
    from: { id: "omar", name: say("Omar", "عمر"), color: "#d1328e" },
    says: say("The notebooks? There are 60 left.", "الدفاتر؟ بقي منها 60."),
  },
] as const;

/** The words come from the store of this device, or from the first who opens the room. */
function whenWritten(editor: SatrainEditor, then: () => void): void {
  const look = setInterval(() => {
    if (!editor.getText().includes(TALK[0].on)) return;
    clearInterval(look);
    then();
  }, 50);
}

/** The conversation the demo begins with, written once by the first who comes. */
async function talk(editor: SatrainEditor, shared: ReturnType<typeof useRoom>): Promise<void> {
  const store = editor.comments.store;
  if (!store || store.threads.getSnapshot().length > 0) return;
  for (const { on, from, says, ...rest } of TALK) {
    const { state } = editor.tiptap;
    let at = -1;
    let blockId = "";
    state.doc.descendants((node, pos) => {
      if (at >= 0) return false;
      if (node.isTextblock) blockId = String(node.attrs["id"] ?? "");
      const found = node.isText ? (node.text ?? "").indexOf(on) : -1;
      if (found >= 0) at = pos + found;
      return true;
    });
    const mark = state.schema.marks["comment"];
    if (at < 0 || !mark) continue;
    const by = (user: typeof from) => yjsCommentStore({ doc: shared.doc, user });
    const thread = await by(from).create({
      anchor: { kind: "text", blockId, quote: on },
      body: doc(p(text(says))),
    });
    if ("answer" in rest)
      await by(rest.answer.from as typeof from).reply(thread.id, doc(p(text(rest.answer.says)))); // as-ok: same shape
    const { view } = editor.tiptap;
    view.dispatch(
      view.state.tr
        .addMark(at, at + on.length, mark.create({ threadId: thread.id }))
        .setMeta("addToHistory", false),
    );
  }
}

function App(): React.JSX.Element {
  const look = useLook();
  const user = useMemo(me, []);
  const url = query.get("url");
  const demo = !query.has("room");
  const sync = useRoom({
    room: query.get("room") ?? say("demo-page", "demo-page-ar"),
    user,
    content: start,
    ...(url ? { url } : {}),
    ...(query.has("nostore") ? { store: false } : {}),
  });
  return (
    <Page title={say("Shared page", "صفحة مشتركة")} look={look}>
      <Editor
        sync={sync}
        locale={look.locale}
        user={user}
        theme={look.theme}
        onReady={(editor) => {
          Object.assign(window, { __editor: editor, __sync: sync });
          if (demo) whenWritten(editor, () => void talk(editor, sync));
        }}
      >
        {demo ? <CommentsPanel /> : null}
      </Editor>
    </Page>
  );
}

const container = document.getElementById("root");
if (container) createRoot(container).render(<App />);
