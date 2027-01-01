import "@satrain/styles/satrain.css";
import {
  build,
  defineNestedEditorBlock,
  type JSONObject,
  LOCALES,
  type LocaleDefinition,
} from "@satrain/core";
import {
  Button,
  Editor,
  type EditorComponents,
  type EditorProps,
  type EditorUI,
  useCounts,
  useEditorContext,
} from "@satrain/react";
import { type CSSProperties, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE } from "./address.ts";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";
import "./customize.css";

/** One small editor per way to make Satrain yours (`?locale=ar`, `?theme=dark`): `docs/recipes/customize.md`. */
const ar = LOCALE === "ar";
const text = (value: string): JSONObject => build.doc(build.p(build.text(value)));

// 1. Tokens: any `--satrain-*` variable, set on the root (or in your own CSS).
const brand = (dark: boolean): CSSProperties =>
  ({
    "--satrain-accent": dark ? "#7ad1b4" : "#0b6e55",
    "--satrain-accent-hover": dark ? "#97dfc7" : "#095844",
    "--satrain-accent-subtle": dark ? "#12342a" : "#e6f4ef",
    "--satrain-fg-on-accent": dark ? "#0a1f18" : "#ffffff",
    "--satrain-font-sans": "Georgia, 'Noto Naskh Arabic', serif",
  }) as CSSProperties; // as-ok: React types know no custom properties

// 2. Items: rows of your own in the menus, a button of your own in the toolbar, and rows taken away.
const signature = say("Signature", "التوقيع");
const sign = (e: Parameters<NonNullable<EditorProps["onReady"]>>[0]): boolean =>
  e.commands.insertText(say("Ada Lovelace", "آدا لوفلايس"));
const ITEMS: EditorUI = {
  slash: {
    add: [{ id: "signature", title: signature, icon: "sparkles", group: "text", run: sign }],
    remove: ["toc", "pageBreak"],
    order: ["lists", "text"],
  },
  blockMenu: {
    add: [
      {
        id: "important",
        label: say("Mark as important", "تمييزه كمهم"),
        icon: "star",
        run: (id, e) => void e.blocks.update(id, { attrs: { backgroundColor: "yellow-bg" } }),
      },
    ],
    remove: ["m-lang", "m-dir"],
  },
  bubble: { items: ["bold", "italic", "link"] },
};

// 4. Components: your own part where the built-in one would stand.
function Counts(): React.JSX.Element {
  const { editor } = useEditorContext();
  const { words } = useCounts(editor);
  return (
    <p className="cz-counts" role="status" dir="ltr">
      {editor.t.number(words)} / {editor.t.number(100)}
    </p>
  );
}
const COMPONENTS: EditorComponents = { StatusBar: Counts };

// 6. Words: a locale is data, so a few messages can be yours.
const base = LOCALES[ar ? "ar" : "en"] as LocaleDefinition; // as-ok: both are built in
const WORDS: LocaleDefinition = {
  ...base,
  messages: { ...base.messages, "editor.placeholder": say("Dear diary…", "مذكرتي العزيزة…") },
};

// 7. A block of your own, with an editor inside it.
const recipeCard = defineNestedEditorBlock({
  id: "recipeCard",
  storage: { kind: "attr" },
  editor: { preset: "comment" },
  label: say("Recipe", "وصفة"),
});

function Example({ title, ...props }: EditorProps & { readonly title: string }): React.JSX.Element {
  return (
    <section className="pg-section" aria-label={title}>
      <h2>{title}</h2>
      <Editor preset="blocks" frame="box" toolbar={false} {...props} />
    </section>
  );
}

function App(): React.JSX.Element {
  const look = useLook("light");
  const common = { theme: look.theme, locale: look.locale };
  const dark =
    look.theme === "dark" ||
    (look.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  return (
    <Page title={say("Make it yours", "خصص المحرر")} look={look} parts>
      <Example
        {...common}
        title={say("Tokens", "المتغيرات")}
        toolbar={["bold", "italic", "|", "bulletList", "taskList"]}
        style={brand(dark)}
        content={build.doc(
          build.p(
            build.text(say("Green like the door, and set in ", "أخضر مثل الباب، ومكتوب ")),
            build.text(say("a book type", "بخط الكتب"), build.marks.link("https://example.com")),
          ),
        )}
      />
      <Example
        {...common}
        title={say("Items", "العناصر")}
        ui={ITEMS}
        toolbar={["bold", "|", { id: "signature", label: signature, icon: "sparkles", run: sign }]}
        content={text(say("Signed by ", "بتوقيع "))}
      />
      <Example
        {...common}
        title={say("Slots", "المواضع")}
        content={text(
          say(
            "Two new tables arrived on Tuesday, and the window by the stairs opens again.",
            "وصلت طاولتان جديدتان يوم الثلاثاء، وعادت النافذة عند الدرج تفتح.",
          ),
        )}
        slots={{
          header: <p className="cz-title">{say("Weekly notes", "ملاحظات الأسبوع")}</p>,
          footer: (editor) => (
            <div className="cz-foot">
              <Button onClick={() => editor.commands.undo()}>{say("Discard", "تجاهل")}</Button>
              <Button variant="primary" onClick={() => editor.focus("end")}>
                {say("Keep writing", "تابع الكتابة")}
              </Button>
            </div>
          ),
        }}
      />
      <Example
        {...common}
        title={say("Components", "المكونات")}
        statusBar
        components={COMPONENTS}
        content={text(
          say(
            "Say it in a hundred words, and then take ten of them away.",
            "قلها في مئة كلمة، ثم احذف منها عشرا.",
          ),
        )}
      />
      <Example
        {...common}
        title={say("Class names", "أسماء الأصناف")}
        toolbar={["bold", "italic", "link"]}
        classNames={{ editor: "cz-paper", toolbar: "cz-bar", content: "cz-words" }}
        content={text(say("One line, in the middle, large.", "سطر واحد كبير في الوسط."))}
      />
      <Example title={say("Words", "الكلمات")} theme={look.theme} locale={WORDS} />
      <Example
        {...common}
        title={say("Your own block", "كتلة من صنعك")}
        extend={[recipeCard]}
        ui={{
          slash: {
            add: [
              {
                id: "recipeCard",
                feature: "recipeCard",
                title: say("Recipe", "وصفة"),
                icon: "copy",
                group: "page",
                run: (e) => e.commands.insertBlock("recipeCard", { doc: text("") }),
              },
            ],
          },
        }}
        content={build.doc(
          build.p(build.text(say("Tea for two", "شاي لاثنين"))),
          build.node("recipeCard", {
            doc: text(say("Two spoons, four minutes, no sugar.", "ملعقتان، أربع دقائق، بلا سكر.")),
          } as never),
        )}
      />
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
