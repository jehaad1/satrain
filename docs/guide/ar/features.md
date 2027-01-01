# المزايا

لكل ميزة أزرارها واختصاراتها وقواعد اللصق الخاصة بها. تختفي هذه العناصر عند إيقاف الميزة.

<!-- demo: document -->

## تشغيل المزايا وإيقافها

```tsx
import { Editor } from "@satrain/react";

<Editor
  preset="blocks"
  features={{
    video: false,
    heading: { levels: [1, 2, 3] },
    fontFamily: true,
  }}
/>;
```

تشغل `true` الميزة، وتوقفها `false`، ويحدد الكائن خياراتها. الاسم الخاطئ أو الخيار الخاطئ خطأ في الأنواع.

في `blocks` يظهر نص `placeholder` الذي تختاره عندما يكون المستند فارغا. بعد أن تبدأ الكتابة، تظهر تلميحات الكتل في الفقرات الفارغة الأخرى.

تجد في [كل المزايا](../../generated/reference/features.md) كل واحدة مع اختصاراتها وخياراتها والإعدادات التي تشملها.

المستند الذي يستخدم ميزة أوقفتها يفقد ذلك الجزء عند فتحه، ويذكره `onLoadIssues`. أوقف المزايا قبل أن يكتب الناس لا بعد ذلك.

## لون النص وحجمه وخطه

في `document` الثلاثة كلها، وفي `blocks` و`article` اللون فقط. شغل البقية مثل أي ميزة:

```tsx
import { Editor } from "@satrain/react";

<Editor
  preset="blocks"
  features={{
    fontSize: { min: 10, max: 72 },
    fontFamily: true,
    textColor: true,
  }}
  paste={{ colors: "map", fonts: "map" }}
/>;
```

تخزن الألوان بأسمائها، مثل `red`، فتناسب الفاتح والداكن. ويستطيع الناس اختيار أي لون آخر، وهذا يبقى كما هو. [أضف ألوانك](toolbar.md#ألوانك) إلى القوائم. يغير `Mod+Shift+.` و`Mod+Shift+,` الحجم.

يقرر `paste` ما يحدث لألوان النص الملصق وخطوطه. تختار `map` الأقرب من المحرر، وتتركها `keep`، وتزيلها `drop`. لا يتسع Markdown للألوان ولا الأحجام ولا الخطوط.

## المعادلات

يخزن المحرر TeX ويعرض مصدره. لرسمه أحضر أداة رسم مثل [KaTeX](https://katex.org):

```tsx
import { Editor } from "@satrain/react";
import katex from "katex";
import "katex/dist/katex.min.css";

const render = (
  latex: string,
  display: boolean,
  target: HTMLElement,
) => {
  katex.render(latex, target, {
    displayMode: display,
    throwOnError: false,
  });
  return true;
};

const features = { math: { render } };

export const Page = () => (
  <Editor preset="blocks" features={features} />
);
```

حجم KaTeX كبير. لتحميله عند الحاجة فقط، أعد `false` حتى يصل، ثم نفذ `document.dispatchEvent(new Event("satrain:math-ready"))`.

## روابط الملاحظات والوسوم وتواريخ الاستحقاق

ثلاث مزايا متوقفة في كل الإعدادات، لأنها تفيد التطبيقات التي فيها ملاحظات فقط:

- `noteLink`: يكتب الناس `[[` للربط بملاحظة أخرى. أعط المحرر قائمة `mentions.notes` ليبحث فيها.
- `tag`: تصبح `#name` في النص وسما يمكن فتحه.
- `due`: تحدد `@tomorrow` أو `@tue 5pm` في مهمة تاريخ استحقاقها. تفهم الإنجليزية والعربية.

<!-- host:
declare const openTag: (name: string) => void;
declare const openNote: (id: string) => void;
-->
```tsx
import { Editor } from "@satrain/react";

const features = {
  tag: { open: (name: string) => openTag(name) },
  noteLink: {
    open: ({ noteId }: { noteId: string }) => openNote(noteId),
  },
  due: true,
};

export const Page = () => (
  <Editor preset="blocks" features={features} />
);
```

## للقراءة فقط، وللتعليق فقط، والمقفل

```tsx
import { Editor } from "@satrain/react";

<Editor mode="readOnly" />;
```

<!-- demo: readonly -->

| الوضع | ما يستطيعه الناس |
| --- | --- |
| `edit` | كل شيء |
| `readOnly` | القراءة والتحديد والنسخ |
| `commentOnly` | القراءة والتعليق |
| `checkOnly` | القراءة وتعليم المهام |
| `locked` | القراءة. لمستند مغلق حاليا |

الأوضاع ترشد الشخص أمام الشاشة. ويبقى على خادمك أن يفحص من يحق له الحفظ. راجع [الأمان](security.md).

## المزيد عن كل ميزة

- [الجداول](tables.md)
- [الوسائط والرفع والتضمين](media.md)
- [التعليقات](comments.md)
- [قواعد البيانات](databases.md)
- [كتلة من صنعك](custom-block.md)
