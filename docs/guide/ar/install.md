# التثبيت

استخدم React وReact DOM بإصدار 18.3 أو 19، أو اتبع [دليل ShadowJS](shadow.md). في Vue وSvelte وAngular وSolid وصفحات HTML يأتي React مع العنصر نفسه.

## أضفه إلى تطبيقك

تحتاج حزم المحرر إلى Node 20 أو أحدث، وحزمة ShadowJS إلى Node 22.12 أو أحدث. قد تتطلب بيئة تطبيقك إصدارا أحدث.

<!-- tabs -->

### Next.js

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

ضع المحرر في ملف يبدأ بـ `"use client"`، ثم استخدمه في أي صفحة:

```tsx
// app/note-editor.tsx
"use client";
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";

export const NoteEditor = () => <Editor preset="blocks" />;
```

في صفحة [البيئات الأخرى](frameworks.md) بقية التفاصيل، ومنها Pages Router وTailwind وما يرسله الخادم.

### Vite مع React

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
// src/main.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Editor preset="blocks" />);
```

لا تضف شيئا إلى `vite.config.ts`.

### ShadowJS وDusk

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

استخدم الإصدار نفسه من `@shadow-js/core` و`@shadow-js/web` بدءا من 1.3.0 ضمن سلسلة 1.x. راجع أمثلة Vite والعرض من الخادم في [دليل ShadowJS وDusk](shadow.md).

### Vue

```sh
npm install @satrain/element
```

```vue
<script setup>
import "@satrain/element";
import { ref } from "vue";

const note = ref("");
</script>

<template>
  <satrain-editor v-model="note" format="html" />
</template>
```

أخبر Vue أن الوسم عنصر في الصفحة وليس مكونا من مكوناتك:

```js
// vite.config.js
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

const isCustomElement = (tag) => tag === "satrain-editor";

export default defineConfig({
  plugins: [
    vue({ template: { compilerOptions: { isCustomElement } } }),
  ],
});
```

### Svelte

```sh
npm install @satrain/element
```

```svelte
<script>
  import "@satrain/element";

  let note = $state("");
</script>

<satrain-editor
  format="html"
  value={note}
  oninput={(event) => (note = event.currentTarget.value)}
></satrain-editor>
```

لا تحتاج أي إعداد.

### HTML

الصفحة التي بلا أداة بناء تحتاج مجلدا واحدا بجانبها:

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

يرسل النموذج النص كما يرسل نص أي حقل آخر.

<!-- /tabs -->

## Angular وSolid وExpo

تستخدم Angular وSolid العنصر نفسه الذي تستخدمه Vue. تجد السطر الخاص بكل منهما، ومعه كل السمات والأحداث، في [صفحة الحزمة](../../../packages/element/README.md#in-a-framework). أما تطبيق Expo فيعرض المحرر داخل [DOM component](../../recipes/expo.md).

أكمل من [البداية](start.md).

## حزم يمكنك إضافتها

| الحزمة | ما تضيفه |
| --- | --- |
| `@satrain/collab` | التحرير المشترك عبر Yjs أو خادمك |
| `@satrain/ai` | المساعد والوكلاء |
| `@satrain/database` | قواعد بيانات في مخزنك. تأتي مع `@satrain/react` |
| `@satrain/locales` | 38 [لغة](languages.md) أخرى |
| `@satrain/export` | Word وExcel وCSV |
| `@satrain/expo` | ربط تجريبي مع مكونات DOM في Expo |
| `@satrain/testing` | أدوات لاختباراتك |

## التحديث

لكل الحزم رقم إصدار واحد، فحدثها معا:

```sh
npm install @satrain/core@latest @satrain/react@latest @satrain/styles@latest
```

راجع [سجل التغييرات](https://satrain.jehaad.com/changelog/) قبل التحديث. قبل 1.0 قد تحتاج إلى تعديل الكود عند تغير الرقم الأوسط.

## إذا حدثت مشكلة

| ما تراه | ما تفعله |
| --- | --- |
| في تطبيقك إصداران من `@satrain/core` | حدث كل الحزم في أمر واحد |
| المحرر بلا أنماط | استورد `@satrain/styles/satrain.css` مرة واحدة. راجع [حل المشكلات](troubleshooting.md) |

## العمل على المحرر نفسه

تحتاج Node 22.18 أو أحدث، وnpm.

```sh
git clone https://github.com/jehaad1/satrain editor
cd editor
npm ci
npm run build
npm run dev
```

هذا يفتح صفحة التجربة. الأمر `npm run pack:all` يكتب كل حزمة كملف في المجلد `.packs`، والأمر `npm run smoke:install` يتأكد من أنها تثبت في تطبيق نظيف. وفي [CONTRIBUTING.md](https://github.com/jehaad1/satrain/blob/main/CONTRIBUTING.md) بقية التفاصيل.
