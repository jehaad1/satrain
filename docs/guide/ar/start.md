# ابدأ من هنا

سطرين (Satrain) محرر نصوص لتطبيقات React وNext.js وShadowJS وVue وSvelte وAngular وHTML. مكون واحد لحقل التعليق ولصفحة كاملة، وصيغة JSON واحدة.

## أضفه إلى تطبيقك

<!-- tabs -->

### React

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Editor } from "@satrain/react";

type Props = { save(doc: JSONObject): void };

export const Page = ({ save }: Props) => (
  <Editor
    preset="blocks"
    content="# اكتب لي سطرين"
    contentType="markdown"
    onChange={(change) => save(change.getJSON())}
  />
);
```

### Next.js

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
"use client";
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Editor } from "@satrain/react";

type Props = { save(doc: JSONObject): void };

export const Page = ({ save }: Props) => (
  <Editor
    preset="blocks"
    content="# اكتب لي سطرين"
    contentType="markdown"
    onChange={(change) => save(change.getJSON())}
  />
);
```

### ShadowJS

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/shadow";

export const Page = () => (
  <Editor preset="blocks" styles={false} />
);
```

ستجد إعداد Vite والخادم في [ShadowJS وDusk](shadow.md).

### Vue

```sh
npm install @satrain/element
```

```vue
<script setup>
import "@satrain/element";
import { ref } from "vue";

const note = ref("# اكتب لي سطرين");
</script>

<template>
  <satrain-editor v-model="note" format="markdown" />
</template>
```

يحتاج Vue إلى سطر في `vite.config.js` ليتعرف على الوسم. ستجده في [التثبيت](install.md#vue).

### Svelte

```sh
npm install @satrain/element
```

```svelte
<script>
  import "@satrain/element";

  let note = $state("# اكتب لي سطرين");
</script>

<satrain-editor
  format="markdown"
  value={note}
  oninput={(event) => (note = event.currentTarget.value)}
></satrain-editor>
```

### HTML

```sh
npm install @satrain/element
cp -r node_modules/@satrain/element/dist/standalone satrain
```

```html
<script type="module" src="./satrain/satrain.js"></script>

<form>
  <satrain-editor name="note" format="html"></satrain-editor>
</form>
```

يرسل النموذج النص كما يرسل أي حقل آخر.

<!-- /tabs -->

تحتاج إلى React 18.3 أو 19، ولا تحتاج إلى شيء مع البيئات الأخرى لأن العنصر يأتي بما يلزمه. ستجد الإصدارات وAngular وSolid في [التثبيت](install.md).

هذا ما ستحصل عليه. اكتب `/` لإدراج كتلة، وحدد نصا لتنسيقه.

<!-- demo: blocks -->

## ما تحتاج معرفته أولا

- يقرأ المحرر `content` مرة واحدة عند إنشائه. لفتح مستند آخر غير `documentKey`.
- ينتظر `onChange` حتى يتوقف الشخص عن الكتابة لحظة. اطلب منه JSON أو HTML أو Markdown أو نصا عاديا. لا يحدث أي تحويل قبل أن تطلبه.
- استورد ملف الأنماط مرة واحدة في التطبيق.

## اختر إعدادا جاهزا

الإعداد الجاهز (preset) مجموعة مزايا تناسب مهمة واحدة.

| الإعداد | يناسب | ما فيه |
| --- | --- | --- |
| `inline` | العناوين والأسماء | سطر واحد مع التنسيق والروابط |
| `mini` | الملاحظات القصيرة | التنسيق والروابط |
| `chat` | صناديق الرسائل | يضيف الاقتباس والقوائم والكود والإشارات والإيموجي |
| `comment` | التعليقات | يضيف قوائم المهام والتمييز |
| `article` | الكتابة الطويلة | يضيف العناوين والتنبيهات والمعادلات والصور والتضمين |
| `blocks` | صفحات الكتل | يضيف الجداول والأقسام القابلة للطي والأعمدة والملفات والتعليقات وفواصل الصفحات |
| `document` | صفحات للطباعة | نوع الخط وحجمه والجداول وفواصل الصفحات |
| `none` | محرر من تصميمك | فقرات نصية تبدأ منها |

يمكنك إضافة مزايا أو إزالتها في أي إعداد. [قواعد البيانات](databases.md) مثلا تعمل في `blocks` ومتوقفة في غيره. راجع [المزايا](features.md).

يمكنك فتح تعليق في `blocks` من دون تحويله. إذا فتحت صفحة في محرر أصغر، راجع `onLoadIssues` لمعرفة ما لا يدعمه.

## اعرض مستندا بلا محرر

القوائم والخلاصات والصفحات المنشورة لا تحتاج محررات. استخدم `<Content>`:

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const doc: JSONObject;
-->
```tsx
import { Content } from "@satrain/react/ssr";

export const Published = () => <Content content={doc} />;
```

يعمل في React Server Components ولا يرسل كود المحرر إلى المتصفح. راجع [العرض من الخادم](ssr.md).

## محرر صغير للمهام الصغيرة

لحقل تعليق، حمل المزايا الخاصة بالتعليقات فقط:

```tsx
import { CommentEditor } from "@satrain/react/profiles";

export const Reply = () => (
  <CommentEditor placeholder="Write a reply" />
);
```

يشرح دليل [الأداء](performance.md) كيف تختار المحرر وتضيف إليه مزايا.

## التالي

- [الحفظ والاستعادة](saving.md): قاعدة بياناتك، وإعادة المحاولة، ونافذتان مفتوحتان
- [ShadowJS وDusk](shadow.md)
- [Next.js وVite وغيرهما](frameworks.md)
- [المحتوى: فتح وقراءة وتغيير](content.md)
- [التنسيق](styling.md)
- [شريط الأدوات والقوائم](toolbar.md)
