# الأداء

اعرض النص من دون محرر إلى أن يبدأ القارئ بالتعديل. لحقل بسيط، اختر محررا يحمل المزايا التي تحتاجها فقط.

## نصوص كثيرة في صفحة واحدة

لعرض قائمة رسائل استخدم `<Content>` حتى لا تنشئ محررا لكل رسالة:

<!-- host:
import type { JSONObject, KeyValueStore } from "@satrain/core";
declare const doc: JSONObject;
declare const rows: readonly { id: string; json: JSONObject }[];
declare const save: (id: string, json: JSONObject) => void;
declare const send: (json: JSONObject) => void;
declare const store: KeyValueStore;
declare const docId: string;
-->
```tsx
import { Content } from "@satrain/react/ssr";

export const Feed = () =>
  rows.map((row) => <Content key={row.id} content={row.json} />);
```

وإذا كان الناس يعدلون كل واحد منها فاستخدم `LazyEditor`. شكله مثل `<Content>`، ويصبح محررا عندما ينقر الشخص أو يكتب:

```tsx
import { LazyEditor } from "@satrain/react";

export const Notes = () =>
  rows.map((row) => (
    <LazyEditor
      key={row.id}
      label="Note"
      content={row.json}
      onCommit={(json) => save(row.id, json)}
    />
  ));
```

تعمل `onCommit` مرة واحدة عندما يخرج الشخص، وفقط إذا تغير شيء. والمفتاح الذي فتح المحرر يكتب فيه.

## أرسل كودا أقل

لحقل تعليق، استخدم `CommentEditor` من `@satrain/react/profiles`. لا يحتاج هذا الحقل إلى كود الجداول والوسائط وقواعد البيانات:

```tsx
import { CommentEditor } from "@satrain/react/profiles";

export const Reply = () => (
  <CommentEditor placeholder="Write a reply" />
);
```

الموجود منها `InlineEditor` و`MiniEditor` و`ChatEditor` و`CommentEditor` و`ArticleEditor` و`ChatComposer`. والمستندات واحدة، فالتعليق يفتح في المحرر الكامل لاحقا.

إذا كان في الصفحة محرر كامل وصندوق تعليق، فاستخدم الاستيراد الكامل للاثنين. الاستيراد الثاني لا يضيف إلا كودا.

### ما لا تحمله المحررات الصغيرة

تبدأ هذه المحررات بالإنجليزية. مرر لغة الواجهة والخدمات التي تحتاجها:

```tsx
import {
  journalService,
  LOCALES,
  searchService,
} from "@satrain/core";
import { ArticleEditor } from "@satrain/react/profiles";

const services = { search: searchService, journal: journalService };

export const Page = () => (
  <ArticleEditor
    locale={LOCALES.ar}
    services={services}
    journal={{ store, docId }}
  />
);
```

| الخدمة | ما تفعله |
| --- | --- |
| `searchService` | البحث والاستبدال |
| `journalService` | الاستعادة بعد الانهيار |
| `agentService` | تشغيل `editor.agent` |
| `sortService` | تشغيل `blocks.sort` |

### خليط من عندك

إذا أنشأت المحرر من `@satrain/core/lean` وعرضت قوائم أو لوحات أو نوافذ من تصميمك، أضف رسائلها قبل عرضها. يضيفها `createEditor` من `@satrain/core` تلقائيا، وتحمل واجهة React رسائلها عند الحاجة.

```ts
import { createEditor, FIRST_LOCALES, MORE_MESSAGES } from "@satrain/core/lean";
import { comment } from "@satrain/core/profiles";

const editor = createEditor({ ...comment, locale: FIRST_LOCALES.ar });
editor.t.extend(MORE_MESSAGES);
```

في `@satrain/react/lean` نفس المحرر بلا أي مزايا. تمرر أنت ما تريد:

```tsx
import { builtinFeatureList } from "@satrain/core";
import { comment } from "@satrain/core/profiles";
import { Editor } from "@satrain/react/lean";

const table = builtinFeatureList.filter(
  (feature) => feature.id === "table",
);
const catalogue = [...comment.catalogue, ...table];

export const Page = () => (
  <Editor
    {...comment}
    catalogue={catalogue}
    features={{ table: true }}
  />
);
```

تجلب `builtinFeatureList` كل المزايا إلى الحزمة، فهذا المثال يبين الشكل ولا يوفر شيئا. للتوفير الحقيقي خذ المزايا من الملفات الجاهزة في `@satrain/core/profiles` أو اكتب مزاياك.

## اجعل الرسم خفيفا

- اقرأ المستند في `onChange` لا مع كل ضغطة. تمر `getJSON` و`getHTML` و`getMarkdown` على المستند كله.
- ضع `features` و`ui` و`toolbar` و`extend` خارج المكون، أو استخدم memo.
- لتعرض شيئا من المحرر استخدم selector. لا يعاد رسم المكون إلا إذا تغير الجواب:

```tsx
import { useEditor, useEditorState } from "@satrain/react";

export function Words() {
  const words = useEditorState(
    useEditor(),
    (editor) => editor.stats().words,
  );
  return <span>{words}</span>;
}
```

- لا تخزن المستند في React state مع كل تغيير. هو موجود في المحرر.

## المستندات الطويلة

مع زيادة عدد الكتل قد يستغرق المتصفح وقتا أطول لترتيب الصفحة. جرب الكتابة والتمرير في مستند يشبه مستنداتك على الأجهزة التي يستخدمها القراء.

للنصوص الطويلة جدا:

- قسم المستند إلى فصول أو صفحات، وافتح واحدا في كل مرة.
- أوقف ما لا تحتاجه، مثل شريط الحالة.
- ضع حدودا حتى لا يملأ لصق واحد الصفحة:

```tsx
import { Editor } from "@satrain/react";

<Editor limits={{ maxBlocks: 10_000, maxCharacters: 500_000 }} />;
```

## قس بنفسك

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
const { readyMs, blocks, lastTransactionMs } =
  editor.diagnostics.metrics();
```

يكتب المحرر أيضا علامات تبدأ بـ `satrain:` في الخط الزمني للمتصفح. راجع [المراقبة](../../recipes/observability.md).
