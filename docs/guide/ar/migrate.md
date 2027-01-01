# الانتقال من محرر آخر

أحضر المستندات التي لديك. يقرأ سطرين كتل BlockNote وصيغة TipTap JSON وHTML وMarkdown، ويخبرك بما لم يستطع الاحتفاظ به.

حول نسخة أولا، واقرأ الملاحظات قبل أن تحفظ شيئا فوق الأصل.

## من BlockNote

تحول `importBlockNote` كتل BlockNote المخزنة إلى مستند سطرين. تمررها بنفسك، لأن أغلب التطبيقات لا تحتاجها في حزمتها:

<!-- host: declare const blocks: readonly unknown[]; -->
```tsx
import { importBlockNote } from "@satrain/core";
import { Editor } from "@satrain/react";

<Editor
  content={blocks}
  contentType="blocknote"
  importers={{ blocknote: importBlockNote }}
  onLoadIssues={(issues) => console.table(issues)}
/>;
```

## من TipTap أو ProseMirror

الصيغة هي TipTap JSON، فأغلب المستندات تفتح كما هي. مرر الـ JSON في `content`.

إذا وجد المحرر عنصرا لا يعرفه ذكره في `onLoadIssues`. وإذا كان من عناصرك أنت، فاكتب ميزة تضيف عنصرا بنفس الاسم. راجع [كتلة من صنعك](custom-block.md).

## من HTML أو Markdown

```tsx
import { Editor } from "@satrain/react";

<Editor content="# Notes" contentType="markdown" />;
```

قيمة `contentType` هي `html` أو `markdown` أو `text` أو `json`. والافتراضي `json`.

## حول كل المستندات دفعة واحدة

إذا كان لديك جدول كامل من المستندات، فاستخدم محرك المحتوى في سكربت:

<!-- host:
declare const rows: readonly { id: string; html: string }[];
declare const store: (id: string, json: object) => Promise<void>;
declare const window: { document: Document };
-->
```ts
import { createContentEngine } from "@satrain/core";

// In Node: const { window } = new JSDOM(""); from the package jsdom
const engine = createContentEngine({
  preset: "blocks",
  document: window.document,
});
for (const row of rows) {
  const { json, issues } = engine.load(row.html, "html");
  if (issues.length > 0) console.warn(row.id, issues);
  await store(row.id, json);
}
```

قراءة HTML وحدها تحتاج `document`. أما JSON وMarkdown والنص فتقرأ في Node مباشرة.

## إصدارات المستند

رقم أول إصدار لصيغة المستند هو 1. استخدم `migrations` لتحويل صيغتك الخاصة. إذا غابت خطوة تحويل أو فشلت، يبقى المستند الأصلي للقراءة فقط. المستند المكتوب بإصدار أحدث يفتح للقراءة فقط أيضا، ويمكنك تغيير ذلك من خلال `allowNewer`.
