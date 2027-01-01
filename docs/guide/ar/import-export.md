# الاستيراد والتصدير

تأتي المستندات من Word وExcel وCSV وHTML وMarkdown، وتخرج إليها أيضا.

<!-- demo: markdown -->

| الصيغة | استيراد | تصدير | الحزمة |
| --- | --- | --- | --- |
| JSON | نعم | نعم | `@satrain/core` |
| HTML | نعم | نعم | `@satrain/core` |
| Markdown | نعم | نعم | `@satrain/core` |
| Word (`.docx`) | نعم | نعم | `@satrain/export` |
| Excel (`.xlsx`) وCSV | نعم | نعم، للجداول | `@satrain/export` |
| PDF | لا | من أمر الطباعة في المتصفح | |

صيغة JSON تحتفظ بكل شيء. تحصل على تقرير بما فقدته عند استيراد Word وتصديره، واستيراد Excel وتصدير Markdown. عند استيراد CSV استخدم `onLoss`. تعيد الدوال `getHTML` و`toHTML` و`tableToCsv` و`tableToXlsx` النتيجة فقط.

## Word

<!-- host:
import type { JSONObject, SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
declare const table: JSONObject;
declare const file: File;
declare const doc: JSONObject;
-->
```ts
import { fromDocx, toDocx } from "@satrain/export";

const { bytes, report } = toDocx(editor.getJSON(), {
  title: "Plan",
});

const imported = await fromDocx(
  new Uint8Array(await file.arrayBuffer()),
);
editor.setContent(imported.json);
```

الملف نفسه في `bytes`. ضعه في `Blob` لتقدمه للتنزيل.

تبقى الصور داخل المستند تلقائيا إذا كان حجم كل صورة لا يتجاوز 8 ميغابايت. تجد الملفات الأصلية في `imported.assets` بنفس عنوان `src` لكل صورة. استخدم `images: "data-uri"` إذا لم تحتج إلى قائمة الملفات. راجع `imported.report.losses` لمعرفة ما لم يصل من صور أكبر وملفات SVG ورسومات.

للصور الأكبر أو صور SVG أو إذا كنت تحفظ الصور خارج المستند، مرر دالة الرفع من المحرر عند الاستيراد.

```ts
import { fromDocx } from "@satrain/export";

const uploaded = await fromDocx(new Uint8Array(await file.arrayBuffer()), {
  images: editor.uploads.storeFile,
});
editor.setContent(uploaded.json);
```

يمكنك أيضا تمرير دالة من عندك في `images`. تستقبل كل صورة مرة واحدة على شكل `File` وتعيد عنوانها مباشرة أو في وعد. ينتظر الاستيراد وصول العناوين. إذا فشلت الدالة أو لم تعد عنوانا صالحا، يفشل الاستيراد قبل استبدال المستند.

قاعدة البيانات المحفوظة داخل المستند تكتب كجدول. وإذا كانت صفوفها في مخزنك فمررها مع معرف القاعدة. والقاعدة التي تصل بلا صفوف لا تكتب، ويذكرها التقرير:

```ts
import type { DatabaseContent } from "@satrain/core";
import { toDocx } from "@satrain/export";

declare const rows: DatabaseContent;

const plan = toDocx(editor.getJSON(), {
  databases: new Map([["tasks", rows]]),
});
```

## الجداول

```ts
import { csvToTable, tableToCsv } from "@satrain/export";

const csv = tableToCsv(table, { bom: true });
const back = csvToTable("name,age\nAda,36", {
  onLoss: (losses) => console.log(losses),
});
```

مع `bom` يقرأ Excel العربية قراءة صحيحة. وتقبل `csvToTable` محتوى الملف كما هو أيضا، فتقرأ الملفات التي حفظها Excel بترميز Windows القديم. وتقرأ حتى 5,000 صف و100 عمود، ويخبرك `onLoss` بما زاد على ذلك.

تفعل `tableToXlsx` و`fromXlsx` نفس الشيء مع Excel، ومعهما الخلايا المدمجة والروابط والعرض والألوان واتجاه الجدول. وتظهر النسب والمبالغ وبقية الأرقام كما تظهر في الجدول الأصلي. أما `007` وأرقام الهواتف فتبقى نصا.

الخلايا التي تشبه معادلة تؤمن عند التصدير، حتى لا يشغلها برنامج الجداول.

## HTML وMarkdown

<!-- demo: import -->

تعطيك `editor.getHTML()` و`editor.getMarkdown()` المستند المفتوح. وبلا محرر استخدم محرك المحتوى:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const { json } = engine.load(doc);
const html = engine.toHTML(json);
const { output, report } = engine.toMarkdown(json);
```

افتح المستند عبر `load` لفحصه أولا، خاصة إذا أرسله شخص آخر. تفحص `toHTML` المستند مرة أخرى، أما `toMarkdown` فتعتمد على نتيجة الفحص الأول.

يفقد Markdown العادي الألوان ومعرفات الكتل وأشياء قليلة أخرى، وتجدها في `report.losses`.

## ملفات تعود كما كانت تماما

أحيانا تريد HTML أو Markdown يقرؤه الناس، ويفتح من جديد بلا أي نقص. يستطيع كلاهما أن يحمل المستند في داخله:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const markdown = engine.toMarkdown(doc, { sidecar: true }).output;
const page = engine.toHTMLLossless(doc);
const { json, exact } = engine.fromHTMLLossless(page);
```

تكون `exact` بقيمة `false` إذا عدل أحد الملف. عندها يقرأ مثل أي HTML آخر.

## اللصق

ينظف المحرر أولا ما يلصق من Word وGoogle Docs وNotion وصفحات الويب وبرامج الجداول. تبقى البنية ويذهب التنسيق الغريب. الخيار `paste` يغير القواعد:

```tsx
import { Editor } from "@satrain/react";

<Editor
  paste={{
    colors: "drop",
    remoteImages: "drop",
    lineBreaks: "paragraph",
  }}
/>;
```

- قيمة `colors` و`fonts` هي `map` أو `keep` أو `drop`. تختار `map` أقرب لون في المحرر.
- يترك `remoteImages: "drop"` الصور التي تشير إلى مواقع أخرى.
- يبقي `markdown: "never"` نص Markdown الملصق كما هو.
