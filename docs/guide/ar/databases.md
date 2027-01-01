# قواعد البيانات

قاعدة البيانات كتلة تعرض صفوفا لحقولها أنواع، على شكل جدول أو لوحة أو قائمة أو معرض أو تقويم أو خط زمني أو رسم بياني. تحفظ الصفوف مع المستند، أو تبقى في مخزنك.

<!-- demo: database -->

## أضف قواعد البيانات

لا تحتاج إلى إضافة شيء. قواعد البيانات موجودة في `<Editor preset="blocks">`: اكتب `/database` أو `/board` أو `/calendar`. تحفظ الحقول والعروض والصفوف في المستند وتنتقل معه عند نسخه أو مشاركته. جداول HTML وMarkdown لا تشمل أعمدة الصيغ والتجميع والعلاقات. وتجلب كود العروض مع أول قاعدة.

إذا أردت تحديد الصلاحيات لكل صف أو عرض قاعدة واحدة في عدة صفحات، احفظ الصفوف في مخزنك. ثبت `@satrain/database` ومرر محول البيانات:

```tsx
import {
  DatabaseBlocks,
  memoryDatabaseAdapter,
} from "@satrain/database";
import { Editor } from "@satrain/react";

const adapter = memoryDatabaseAdapter();

export const Page = () => (
  <Editor preset="blocks">
    <DatabaseBlocks adapter={adapter} />
  </Editor>
);
```

الـ adapter الذي في الذاكرة للتجربة، ويفرغ بعد إعادة التحميل. والقواعد المحفوظة في المستند تبقى تفتح منه. تعرض `storedDatabases(json)` هذه القواعد مع صفوفها لتنقلها إلى مخزنك.

في محرر React الكامل، استخدم `features={{ database: true }}` لتشغيل قواعد البيانات في إعداد آخر للصفحات، أو `features={{ database: false }}` لإيقافها في `blocks`. لا تشمل المحررات الصغيرة ميزة قواعد البيانات. مع `@satrain/react/lean` أضف الميزة إلى `catalogue` وشغلها، ثم أضف `<DatabaseBlocks />` لعرض البيانات.

إذا كنت تستورد ملفات أنماط منفردة بدلا من `satrain.css`، فأضف الملفات التي تبدأ بـ `database`.

## ما يستطيعه الناس

- أنواع الحقول: نص ورقم واختيار وتاريخ وخانة تأشير ورابط وبريد وهاتف وشخص وملف وتقييم وعلاقة وتجميع ومعادلة.
- لكل عرض تصفيته وترتيبه ومجموعاته وحقوله الظاهرة.
- يمكن سحب الصفوف والبطاقات والأعمدة، وأغلب ذلك يعمل بلوحة المفاتيح.
- يمكن تصدير الجدول إلى CSV وملؤه منه.

## الـ adapter الخاص بك

يصل الـ adapter العروض ببياناتك. تعيد `schema` و`rows` مخزنا يبدأ بـ `"loading"` ويتغير مع البيانات. وبقية الدوال تعيد promise:

<!-- host:
import type { CellValue, DatabaseSchema, Row, RowPosition, SchemaOp, View } from "@satrain/database";
declare const live: { schema(id: string, set: (schema: DatabaseSchema) => void): void; rows(id: string, set: (rows: readonly Row[], schema: DatabaseSchema) => void): void };
declare const call: <T = void>(name: string, args: object) => Promise<T>;
declare const role: "reader" | "writer";
-->
```ts
import { createStore } from "@satrain/core";
import {
  type DatabaseAdapter,
  evaluateQuery,
  type RowPage,
  type SchemaState,
} from "@satrain/database";

export const adapter: DatabaseAdapter = {
  schema(databaseId) {
    const store = createStore<SchemaState>("loading");
    live.schema(databaseId, (schema) => store.set(schema));
    return store;
  },
  rows(databaseId, query) {
    const store = createStore<RowPage | "loading">("loading");
    live.rows(databaseId, (rows, schema) =>
      store.set(
        evaluateQuery(rows, schema.fields, query, {
          now: Date.now(),
          locale: "en",
        }),
      ),
    );
    return store;
  },
  createRow: (databaseId, values, at) =>
    call<string>("createRow", { databaseId, values, at }),
  updateRow: (rowId, patch) => call("updateRow", { rowId, patch }),
  deleteRows: (rowIds) => call("deleteRows", { rowIds }),
  moveRow: (rowId, at) => call("moveRow", { rowId, at }),
  updateSchema: (databaseId, ops) =>
    call("updateSchema", { databaseId, ops }),
  saveView: (databaseId, view) =>
    call("saveView", { databaseId, view }),
  deleteView: (databaseId, id) =>
    call("deleteView", { databaseId, id }),
  can: () => role === "writer",
};
```

هذه الأدوات من `@satrain/database` تعمل على خادمك أيضا:

- تصفي `evaluateQuery` الصفوف وترتبها وتجمعها. استخدمها للقواعد الصغيرة. وفي الكبيرة صف داخل قاعدة بياناتك.
- تعطي `orderBetween` الصف مكانا بين صفين، فيكتب النقل صفا واحدا.
- تطبق `applySchemaOps` تغيير الحقول على الصفوف، مثلا عندما يصبح حقل نصي رقما.

ويمكن أن يكون في الـ adapter أيضا `createDatabase` لقائمة `/`، و`duplicateDatabase`، و`restoreRows` للتراجع عن الحذف، و`titles` و`databases` للعلاقات.

تخفي `can` عناصر التحكم. وعلى خادمك أن يفحص نفس الصلاحيات في كل دالة.

إذا رفضت دالة فمعنى ذلك أن التغيير لم يحفظ. يبقى ما كتبه الشخص أمامه، ويرى عدد التغييرات التي لم تحفظ ومعها زر لإعادة المحاولة وزر للتجاهل. وتعاد المحاولة وحدها عند عودة الشبكة. وإذا فشل التحميل فأخبر المحرر بالدالة الاختيارية `failed(databaseId)`: مخزن فيه الدالة التي تعيد التحميل، أو `null`.

## افتح صفا، وحدد المسموح

<!-- host:
import type { DatabaseAdapter } from "@satrain/database";
declare const adapter: DatabaseAdapter;
declare const router: { push(path: string): void };
-->
```tsx
import { DatabaseBlocks } from "@satrain/database";
import { Editor } from "@satrain/react";

const limits = { reorderFields: false, addFields: false };

export const Page = () => (
  <Editor preset="blocks">
    <DatabaseBlocks
      adapter={adapter}
      capabilities={limits}
      onOpenRow={(databaseId, rowId) =>
        router.push(`/db/${databaseId}/${rowId}`)
      }
    />
  </Editor>
);
```

المحرر الذي للقراءة فقط يجعل قواعد بياناته للقراءة فقط أيضا.

## العلاقات والتجميع

تربط العلاقة (relation) صفا بصفوف في قاعدة أخرى. ويعد التجميع (rollup) حقلا من تلك الصفوف أو يجمعه. يحسب الـ adapter التجميعات ويعيدها في `computed` مع كل صفحة صفوف، لأنه وحده يستطيع قراءة القاعدة الأخرى. تقوم `computeRollups` و`reverseEdits` و`backfillEdits` بالعمل. وعندما تحذف صفا فأزل معرفه من العلاقات التي تشير إليه.

## المعادلات

```text
prop("Price") * prop("Quantity")
if(prop("Done"), "Done", dateBetween(prop("Due"), today(), "days") < 0 ? "Late" : "")
```

تسمي المعادلات الحقول بعناوينها، وإذا تغير اسم حقل تحدث فيها. ويظهر الخطأ كقيمة مثل `#REF`، ولا يوقف الصفحة أبدا.

## في صفحة منشورة

راجع [العرض من الخادم](ssr.md). تحول `renderDatabaseHtml` الصفوف إلى HTML لا يحتاج سكربتا.

## اسأل عن البيانات

يستطيع المساعد قراءة القواعد التي تسميها، ولا يستطيع تغييرها:

<!-- host:
import type { AIProvider } from "@satrain/ai";
declare const provider: AIProvider;
-->
```tsx
import { AIAssistant, databaseTools } from "@satrain/ai";
import { databaseAiSource } from "@satrain/database";

const tools = databaseTools(
  databaseAiSource(adapter, { databases: ["tasks"] }),
);

export const Assistant = () => (
  <AIAssistant provider={provider} agent={{ tools }} />
);
```

## الحدود

يقرأ استيراد CSV حتى 100,000 صف و200 عمود. والمجاميع أسفل الجدول تشمل الصفوف المحملة فقط. أما صفحة لكل صف والنماذج فتبنيها أنت.
