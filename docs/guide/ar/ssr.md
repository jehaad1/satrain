# العرض من الخادم

يستطيع خادمك إرسال المستند كـ HTML مقروء، بمحرر في الصفحة أو بدونه. يرى الناس ومحركات البحث النص قبل تشغيل أي سكربت.

<!-- demo: static -->

## اعرض مستندا

يحول `Content` المستند المخزن إلى HTML. لا يستخدم hooks، فيعمل في React Server Components:

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const doc: JSONObject;
declare const loadDoc: (id: string) => Promise<JSONObject>;
-->
```tsx
import "@satrain/styles/satrain.css";
import { Content } from "@satrain/react/ssr";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Content content={await loadDoc(id)} />;
}
```

استورده من `@satrain/react/ssr`. المدخل الرئيسي للحزمة يعمل في المتصفح.

يفحص المستند من جديد أثناء العرض، بنفس طريقة المحرر. وتعمل `className` و`theme` و`dir` و`lang` و`numerals` كما تعمل في المحرر.

## المحرر في صفحة معروضة من الخادم

يرسل `<Editor>` مستنده أيضا كـ HTML. وبعد تحميل الصفحة يحل المحرر مكانه بلا قفزة:

```tsx
"use client";
import { Editor } from "@satrain/react";

export const Page = () => <Editor preset="blocks" content={doc} />;
```

يعمل هذا مع Cache Components في Next.js أيضا. الصفحة المبنية مسبقا تحمل المستند المقروء، ويبدأ المحرر في المتصفح. وإذا بنيت محررا من أجزاء بواسطة `useCreateEditor` فضع مكونك داخل `<Suspense>` خاص بك.

مرر `ssr="none"` لإرسال مساحة فارغة بدلا من ذلك، مثلا إذا كانت الصفحة خاصة والنص سيبطئ إرسالها.

## HTML بلا React

لخلاصة أو بريد أو فهرس بحث، استخدم محرك المحتوى:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const html = engine.toHTML(engine.load(doc).json);
const text = engine.toText(doc);
```

أنشئ المحرك مرة واحدة واحتفظ به.

## كتلك الخاصة

يعرف `Content` المزايا المدمجة. إذا كانت مستنداتك تستخدم كتلة من صنعك، فأعطه محركا يعرفها:

<!-- host:
import type { AnyFeature } from "@satrain/core";
declare const recipeCard: AnyFeature;
-->
```tsx
import { createContentEngine } from "@satrain/core";
import { Content } from "@satrain/react/ssr";

const engine = createContentEngine({
  preset: "blocks",
  extend: [recipeCard],
});

export const Published = () => (
  <Content content={doc} engine={engine} />
);
```

## قواعد البيانات في صفحة منشورة

قاعدة البيانات المحفوظة في المستند تظهر جدولا دون أن تفعل شيئا. أما إذا كانت صفوفها في مخزنك فالكتلة لا تحمل إلا مرجعا: اعرض صفوفها أنت، ثم مرر الـ HTML:

<!-- host:
import type { DatabaseSchema, Row } from "@satrain/database";
declare const schema: DatabaseSchema;
declare const rows: readonly Row[];
declare const databaseId: string;
-->
```tsx
import { createContentEngine } from "@satrain/core";
import { renderDatabaseHtml } from "@satrain/database/static";
import { Content } from "@satrain/react/ssr";

const engine = createContentEngine({ preset: "blocks" });
const table = renderDatabaseHtml({ schema, rows });

export const Published = () => (
  <Content
    content={doc}
    engine={engine}
    databases={{ [databaseId]: table }}
  />
);
```

أبق `@satrain/database/static` على الخادم، لأنها تجلب معها أداة العرض الخاصة بخادم React.
