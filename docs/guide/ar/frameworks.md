# Next.js وVite وغيرهما

<!-- host:
declare const html: string;
-->
في React تحتاج إلى مكون يعمل في المتصفح وملف أنماط. إذا كنت تستخدم ShadowJS أو Dusk، اتبع [دليل ShadowJS](shadow.md).

## Next.js مع App Router

استورد ملف الأنماط في الـ layout الرئيسي:

```tsx
// app/layout.tsx
import "@satrain/styles/satrain.css";
import type { ReactNode } from "react";

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

ضع المحرر في ملف يبدأ بـ `"use client"`. وتبقى الصفحة حوله مكون خادم:

```tsx
// app/note-editor.tsx
"use client";
import { Editor } from "@satrain/react";

export const NoteEditor = () => <Editor preset="blocks" />;
```

يرسل الخادم المستند كـ HTML مقروء، ثم يحل المحرر مكانه بعد تحميل الصفحة. التفاصيل في [العرض من الخادم](ssr.md).

## Next.js مع Pages Router

استورد ملف الأنماط في `pages/_app.tsx`، ثم استخدم المحرر في أي صفحة. لا تحتاج `"use client"`:

```tsx
// pages/index.tsx
import { Editor } from "@satrain/react";

export default function Home() {
  return <Editor preset="blocks" />;
}
```

## Vite

```tsx
// src/main.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Editor preset="blocks" />);
```

لا تضف شيئا إلى `vite.config.ts`.

## ShadowJS وDusk

يوضح [دليل ShadowJS](shadow.md) كيف تربط الإشارات وتعرض المستند على الخادم وتضيف شريط أدوات من تصميمك.

## Tailwind

مع Tailwind 4 اكتب ترتيب الطبقات قبل أوامر الاستيراد، حتى تغلب أصنافك أنماط المحرر:

```css
@layer theme, base, satrain, components, utilities;
@import "tailwindcss";
@import "@satrain/styles/satrain.css";
```

مع Tailwind 3، أو أي reset خارج الطبقات، استورد `@satrain/styles/satrain.flat.css` بعد الـ reset بدلا من ذلك. السبب مشروح في [التعايش مع أنماط الصفحة](../../recipes/host-css.md).

## Expo

يعمل المحرر داخل DOM component. صفحة [Expo](../../recipes/expo.md) فيها الإعداد كاملا. هذا الدعم تجريبي ولم يشغل على أجهزة حقيقية.

## بلا React

الحزمة `@satrain/element` هي المحرر كاملا كعنصر في صفحتك، ومعه قوائمه وأشرطة أدواته وأنماطه. تجد أسطر Vue وSvelte والصفحة العادية في [التثبيت](install.md).

```html
<script type="module">
  import "@satrain/element";
</script>

<satrain-editor name="body" placeholder="اكتب شيئا"></satrain-editor>
```

ما تكتبه بين الوسمين هو أول مستند، والمتصفح يقرؤه قبل المحرر. لذلك لا تضع هناك إلا HTML من عندك. أما HTML الذي يأتي من الناس فضعه في `value`، حيث ينظفه المحرر قبل أن يصل إلى الصفحة:

```ts
import "@satrain/element";

const editor = document.querySelector("satrain-editor");
if (editor) {
  editor.format = "html";
  editor.value = html;
}
```

## المحرك وحده

تعمل `@satrain/core` في المتصفح وفي Node وفي الـ workers. لا تحتاج DOM قبل أن تضع المحرر في الصفحة، وليست فيها قوائم ولا أشرطة أدوات:

```ts
import { createEditor } from "@satrain/core";

const element = document.getElementById("editor");
const editor = createEditor({ preset: "blocks" });
if (element) editor.mount(element);
```

استدع `editor.destroy()` عندما تنتهي.

## سياسة أمان محتوى صارمة

لا يستخدم المحرر `eval` ولا سكربتات داخل الصفحة. وفي المتصفح لا يكتب أنماطا في سمات العناصر. أما HTML المحفوظ أو القادم من الخادم ففيه أنماط، مثل عرض أعمدة الجداول. راجع [CSP صارمة](../../recipes/csp.md).
