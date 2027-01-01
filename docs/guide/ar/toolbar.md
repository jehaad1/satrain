# شريط الأدوات والقوائم

أنت تختار ما يعرضه شريط الأدوات والقوائم، وتضيف عناصرك، وتستطيع استبدال أي منها بمكون من عندك.

<!-- demo: styling -->

## شريط الأدوات

عند تشغيل شريط الأدوات الثابت، يحجز المحرر مكانه حتى تكتمل عملية تحميل الأزرار.

مرر قائمة لتختار الأزرار وترتيبها. العلامة `"|"` فاصل:

```tsx
import { Editor } from "@satrain/react";

<Editor
  preset="article"
  toolbar={[
    "heading", "|", "bold", "italic", "link", "|", "bulletList",
    "undo",
  ]}
/>;
```

يعرض `toolbar={true}` الشريط المعتاد، ويخفيه `toolbar={false}`. الأسماء المدمجة:

- النص: `bold` و`italic` و`underline` و`strike` و`code` و`highlight` و`subscript` و`superscript` و`link` و`clearFormatting`
- الشكل: `heading` و`turnInto` و`align` و`colors` و`textColor` و`fontSize` و`fontFamily` و`highlightColor`
- الكتل: `bulletList` و`orderedList` و`taskList` و`blockquote` و`codeBlock` و`divider`
- غيرها: `comment` و`undo` و`redo`

لا يظهر زر ميزته متوقفة. وإذا ضاق المحرر تنتقل الأزرار الأخيرة إلى قائمة. وعلى شاشة اللمس يحل شريط في الأسفل مكان هذا الشريط.

## زر من عندك

ضع كائنا داخل القائمة:

```tsx
import { Editor, type ToolbarCustomItem } from "@satrain/react";

const today: ToolbarCustomItem = {
  id: "today",
  label: "Insert today's date",
  icon: "sparkles",
  run: (editor) =>
    editor.commands.insertText(new Date().toLocaleDateString()),
};

export const Page = () => (
  <Editor toolbar={["bold", "italic", "|", today]} />
);
```

يأخذ `glyph` رسمك الخاص بدلا من `icon`. ويخبر `pressed` و`can` الزر متى يكون مفعلا ومتى يعمل. أما `label` فهو ما يسمعه الناس ويرونه في التلميح، فاكتبه بلغتهم.

ضع هذه الكائنات خارج المكون، أو استخدم memo.

## قائمة `/`

```tsx
import { Editor, type HostBlockItem } from "@satrain/react";

const signature: HostBlockItem = {
  id: "signature",
  title: "Signature",
  icon: "sparkles",
  group: "text",
  keywords: ["sign", "name"],
  run: (editor) => editor.commands.insertText("Ada Lovelace"),
};

const ui = {
  slash: {
    add: [signature],
    remove: ["toc"],
    order: ["lists", "text"] as const,
  },
};

export const Page = () => <Editor preset="blocks" ui={ui} />;
```

تضع `order` مجموعات في البداية. المجموعات هي `text` و`lists` و`media` و`page` و`data`. وما تضيفه هنا يظهر أيضا في لوحة الأوامر.

## قائمة الكتلة وقائمة التحديد ولوحة الأوامر

<!-- host:
declare const share: (blockId: string) => void;
declare const publish: () => void;
-->
```tsx
import { Editor, type EditorUI } from "@satrain/react";

const ui: EditorUI = {
  blockMenu: {
    add: [
      {
        id: "share",
        label: "Share this block",
        run: (blockId) => share(blockId),
      },
    ],
    remove: ["m-lang"],
  },
  bubble: { items: ["bold", "italic", "link"] },
  palette: {
    add: [
      {
        id: "publish",
        label: "Publish",
        group: "custom",
        run: publish,
      },
    ],
  },
};

export const Page = () => <Editor preset="blocks" ui={ui} />;
```

- تفتح `blockMenu` من المقبض بجانب الكتلة.
- تظهر `bubble` فوق النص المحدد. ويوقفها `bubble={false}` على المحرر.
- تفتح `palette` بالاختصار `Mod+Alt+K`.

## ألوانك

في المحرر اثنا عشر لونا: `gray` و`red` و`orange` و`yellow` و`green` و`teal` و`sky` و`blue` و`indigo` و`purple` و`magenta` و`pink`. الأصفر للخلفيات فقط، لأن الكلمات الصفراء صعبة القراءة. أضف ألوان علامتك إلى كل قوائم الألوان، أو احذف منها:

```tsx
import { Editor, type EditorUI } from "@satrain/react";

const ui: EditorUI = {
  colors: {
    add: [
      { value: "#0f766e", label: "لون العلامة" },
      { value: "#ffd966", label: "عسلي" },
    ],
    remove: ["magenta"],
  },
};

export const Page = () => <Editor preset="blocks" ui={ui} />;
```

- يأخذ `add` ستة أرقام hex واسما. تبقى هذه الألوان كما هي في الفاتح والداكن.
- يغير `remove` القوائم فقط. النص الذي له هذا اللون يحتفظ به.
- لتغيير لون من ألوان المحرر، اضبط متغيراته، مثل `--satrain-teal-fg` و`--satrain-teal-bg` و`--satrain-teal-mark`.

## صفوف يضيفها مكون داخل المحرر

يستطيع مكون من عندك داخل المحرر أن يضيف صفوفه، وتختفي معه:

```tsx
import { Editor, type EditorUI, useEditorUI } from "@satrain/react";

const UI: EditorUI = {
  slash: {
    add: [
      {
        id: "today",
        title: "Today",
        run: (e) =>
          e.commands.insertText(new Date().toDateString()),
      },
    ],
  },
};

function Today() {
  useEditorUI(UI);
  return null;
}

export const Page = () => (
  <Editor preset="blocks">
    <Today />
  </Editor>
);
```

## الأشخاص والصفحات بعد `@`

<!-- host:
declare const people: (query: string, signal: AbortSignal) => Promise<{ id: string; label: string }[]>;
-->
```tsx
import { Editor } from "@satrain/react";

const mentions = {
  users: {
    search: (query: string, { signal }: { signal: AbortSignal }) =>
      people(query, signal),
  },
};

export const Page = () => (
  <Editor preset="blocks" mentions={mentions} />
);
```

الأشخاص في `users` والصفحات في `pages`، وكل منهما قائمة مستقلة. يحتفظ المستند بالمعرف والاسم. والتواريخ والإيموجي تعمل بلا قائمة.

## شيء من عندك حول النص

تضع `slots` محتواك داخل الإطار:

```tsx
import { Button, Editor } from "@satrain/react";

<Editor
  slots={{
    header: <h2>Weekly notes</h2>,
    footer: (editor) => (
      <Button onClick={() => editor.commands.undo()}>Undo</Button>
    ),
  }}
/>;
```

المواضع هي `header` و`beforeContent` و`afterContent` و`footer`.

## استبدل جزءا كاملا

تضع `components` مكونك في مكان الجزء المدمج، ويقرأ المحرر عبر الـ hooks:

```tsx
import {
  Editor,
  useCounts,
  useEditorContext,
} from "@satrain/react";

function Counts() {
  const { editor } = useEditorContext();
  const { words } = useCounts(editor);
  return <p role="status">{editor.t.number(words)} words</p>;
}

const components = { StatusBar: Counts };

export const Page = () => (
  <Editor statusBar components={components} />
);
```

يمكن استبدال كل جزء، والقيمة `null` تحذفه. وكل الأسماء في [الأيقونات والمكونات](icons.md).

## ابن الواجهة كلها

استخدم الأجزاء منفردة إذا كان التخطيط من عندك:

```tsx
import {
  EditorContent,
  EditorProvider,
  useActiveState,
  useCreateEditor,
  useEditor,
} from "@satrain/react";

function BoldButton() {
  const editor = useEditor();
  const on = useActiveState().marks.includes("bold");
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => editor.commands.toggleBold()}
    >
      Bold
    </button>
  );
}

export function Page() {
  const editor = useCreateEditor({ preset: "article" });
  return (
    <EditorProvider editor={editor}>
      <BoldButton />
      <EditorContent editor={editor} />
    </EditorProvider>
  );
}
```

يقرأ `useEditorState(editor, selector)` أي شيء آخر، ولا يعيد الرسم إلا إذا تغير الجواب.

## التالي

- في [خصص المحرر](../../recipes/customize.md) مثال قصير لكل نوع من التغيير
- [الأيقونات والمكونات](icons.md)
- [كتلة من صنعك](custom-block.md)
- [لوحة المفاتيح](keyboard.md)
