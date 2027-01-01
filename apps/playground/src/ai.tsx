import "@satrain/styles/satrain.css";
import { AIAssistant, type AIProvider, type AIStreamEvent } from "@satrain/ai";
import { build } from "@satrain/core";
import { Editor } from "@satrain/react";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { useAnyLocale } from "./any-locale.ts";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say as words } from "./words.ts";

/**
 * A demo model: deterministic, key-less, streams word by word. It reads the request (feature, task text, block ids)
 * the way a real model would, so every AI path of the UI can be tried and tested without a network.
 */
function demoProvider(): AIProvider {
  const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  /** `?word=300`: a slow model, for what happens while it writes. */
  const perWord = Number(new URLSearchParams(location.search).get("word") ?? 15);
  return {
    async *stream(req, ctx): AsyncGenerator<AIStreamEvent> {
      yield { type: "start", requestId: req.requestId, model: "demo" };
      const last = req.messages[req.messages.length - 1];
      const prompt = (last?.role === "user" || last?.role === "tool" ? last.content : "") ?? "";
      // The task stands outside the document, the selection and the context: those are data, never instructions.
      const task = prompt.replace(/<(document|selection|context)>[\s\S]*?<\/\1>/g, "");
      const say = async function* (text: string): AsyncGenerator<AIStreamEvent> {
        for (const word of text.split(/(?<=\s)(?=\S)/)) {
          if (ctx.signal.aborted) return;
          await pause(perWord);
          yield { type: "text", delta: word };
        }
      };
      if (req.feature === "ghost") {
        yield* say(words(" and never ask for a whole evening.", " ولا تطلب أمسية كاملة."));
      } else if (req.feature === "agent") {
        const turn = req.messages.filter((m) => m.role === "assistant").length;
        if (turn === 0) {
          const ids = [...prompt.matchAll(/<!--id:([A-Za-z0-9]{12})-->/g)].map((m) => m[1] ?? "");
          const lastId = ids[ids.length - 1];
          await pause(120);
          if (lastId)
            yield {
              type: "tool_call",
              id: "c1",
              name: "insert_blocks",
              args: {
                position: { after: lastId },
                markdown: words(
                  "## In short\n\nSmall books, read twice.",
                  "## باختصار\n\nكتب صغيرة نقرؤها مرتين.",
                ),
              },
            };
          yield { type: "finish", reason: "tool_calls" };
          return;
        }
        yield* say(words("I added a short summary at the end.", "أضفت ملخصا قصيرا في النهاية."));
      } else if (/Translate/.test(task))
        yield* say(
          words(
            "هذه الجملة تريد أن تكون أقصر وأدفأ.",
            "This sentence wants to be shorter and warmer.",
          ),
        );
      else if (/Rewrite|shorter|expand|grammar|tone/i.test(task))
        yield* say(words("Short books, warm evenings.", "كتب قصيرة وأمسيات دافئة."));
      else if (/Explain/.test(task))
        yield* say(
          words(
            "The writer is not happy with the sentence yet and wants it to say less.",
            "لم يرض الكاتب عن الجملة بعد، ويريدها أن تقول أقل.",
          ),
        );
      else
        yield* say(
          words(
            "One page a day is enough:\n\n- in the morning, before the phone\n- in the evening, instead of it\n\n**It adds up.**",
            "تكفي صفحة واحدة كل يوم:\n\n- في الصباح قبل الجوال\n- وفي المساء بدلا منه\n\n**والقليل يكثر.**",
          ),
        );
      yield { type: "usage", promptTokens: 120, completionTokens: 40 };
      yield { type: "finish", reason: "stop" };
    },
  };
}

const { doc, h, p, text } = build;
const CONTENT = doc(
  h(1, text(words("A letter to a new reader", "رسالة إلى قارئ جديد"))),
  p(
    text(
      words(
        "You asked me where to begin, and I have been walking around the answer for two days.",
        "سألتني من أين تبدأ، وأنا أدور حول الجواب منذ يومين.",
      ),
    ),
  ),
  p(
    text(
      words(
        "This sentence wants to be shorter, and warmer, and it is not there yet, because I keep adding things to it.",
        "هذه الجملة تريد أن تكون أقصر وأدفأ، ولم تصل بعد، لأنني ما زلت أضيف إليها.",
      ),
    ),
  ),
  h(2, text(words("Why small books", "لماذا الكتب الصغيرة"))),
  p(
    text(
      words(
        "What I like about small books is that they fit in a pocket",
        "ما أحبه في الكتب الصغيرة أنها تدخل في الجيب",
      ),
    ),
  ),
);

/** `<AIAssistant>` as a child of the editor is all there is to it: its button comes into the toolbar by itself. */
function App(): React.JSX.Element {
  const provider = useMemo(() => demoProvider(), []);
  const look = useLook();
  const locale = useAnyLocale(look.locale);
  return (
    <Page title={words("Letter", "رسالة")} look={look}>
      <section className="pg-doc" aria-label={words("Letter", "رسالة")}>
        <Editor
          locale={locale}
          content={CONTENT}
          theme={look.theme}
          toolbar
          statusBar
          onReady={(editor) => {
            if (new URLSearchParams(window.location.search).has("diagnostics"))
              window.__satrain = { ...window.__satrain, ai: editor };
          }}
        >
          <AIAssistant provider={provider} ghost={GHOST} />
        </Editor>
      </section>
    </Page>
  );
}
const GHOST = { idleMs: 150, minChars: 8 };

const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
