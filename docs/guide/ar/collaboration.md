# العمل معا

يستطيع عدة أشخاص الكتابة في مستند واحد في نفس الوقت. يرى كل منهم مؤشرات الآخرين، ولا يلغي التراجع إلا تغييراتك أنت.

<!-- demo: collab -->

هناك طريقتان للاتصال. استخدم Yjs إذا كان عندك خادم Yjs أو تريد العمل بلا اتصال لمدة طويلة. واستخدم الخطوات (steps) إذا كان خادمك يستطيع حفظ قائمة مرتبة من التغييرات.

## عبر Yjs

ثبت Yjs بجانب الحزمة، ومعهما الحزمة التي تتصل بخادمك:

```sh
npm install @satrain/collab yjs y-protocols
```

يعمل الإصدار 13.6 وما بعده من 13. نسختان من Yjs في تطبيق واحد لا تعملان معا، ويخبرك `npm ls yjs` إن كان عندك نسختان.

<!-- host:
import type { ConvexSyncOptions, YProviderLike } from "@satrain/collab";
import type { JSONObject, KeyValueStore, OtTransport, UserRef } from "@satrain/core";
import type * as YDoc from "yjs";
declare const ydoc: YDoc.Doc;
declare const provider: YProviderLike;
declare const me: UserRef;
declare const createdHere: boolean;
declare const template: JSONObject;
declare const transport: OtTransport;
declare const api: ConvexSyncOptions["api"];
declare const store: KeyValueStore;
declare const docId: string;
-->
```tsx
import { yjsSync } from "@satrain/collab";
import { Editor, SyncStatusIndicator } from "@satrain/react";
import * as Y from "yjs";

const doc = new Y.Doc();
const sync = yjsSync({ doc, provider, user: me });

export const Page = () => (
  <Editor preset="blocks" sync={sync}>
    <SyncStatusIndicator />
  </Editor>
);
```

المتغير `provider` هو الاتصال من مكتبة Yjs التي تستخدمها، مثل y-websocket أو Hocuspocus. وفي `user` قيمة `id` و`name`، و`color` للمؤشر إن أردت.

كل adapter لمحرر واحد. أنشئ واحدا جديدا لكل مستند.

### ابدأ مستندا جديدا

لا تمرر `content` مع `sync`. إذا فتح شخصان مستندا فارغا فسيضيف كل منهما النص. دع من أنشأ المستند يملؤه:

```ts
import { yjsSync } from "@satrain/collab";

const sync = yjsSync({
  doc: ydoc,
  provider,
  user: me,
  seed: { creator: createdHere, content: () => template },
});
```

### العمل بلا اتصال

```ts
import { yjsStorePersistence, yjsSync } from "@satrain/collab";

const sync = yjsSync({
  doc: ydoc,
  provider,
  user: me,
  persistence: yjsStorePersistence(store, `doc:${docId}`),
});
```

المتغير `store` مخزن مفاتيح وقيم مثل `indexedDbKeyValue({ name: "my-app" })`. وما يكتب بلا اتصال يرسل عندما يعود.

إذا كتب شخصان بلا اتصال بقي عمل كل منهما: يمكن لأحدهما أن يرتب الكتل أو ينقلها بينما يكتب الآخر فيها. الاستثناء النادر أن يعيد الاثنان كتابة الأحرف نفسها في كلمة واحدة أكثر من مرة، أو أن يقسما السطر نفسه وينقلاه، فقد يضيع حرف أو يعود أو يتكرر. ويعرض سجل الإصدارات ما كان قبل ذلك.

## عبر خادمك

ترسل `openOtSync` خطوات صغيرة. يرتبها خادمك ويمررها إلى البقية:

```ts
import { createEditor, openOtSync } from "@satrain/core";

const sync = await openOtSync({ transport, user: me });
const editor = createEditor({
  preset: "blocks",
  sync,
  content: sync.initial,
});
```

هنا `content: sync.initial` صحيح، لأنه جاء من الخادم.

ولمن يستخدم Convex اتصال جاهز. مرر له دوالك:

```ts
import { convexSync } from "@satrain/collab";

const sync = await convexSync({
  api,
  schema: { preset: "blocks" },
  user: me,
});
```

هذا مختبر على نموذج من الخادم، ولم يشغل على Convex حقيقي.

## اعرض حالة الاتصال

يبين `<SyncStatusIndicator>` هل وصلت التغييرات إلى الخادم. ولعرض من عندك يعيد `useSyncStatus` إحدى القيم `idle` أو `connecting` أو `synced` أو `syncing` أو `offline` أو `error`.

إذا رفض الخادم شخصا، يصبح المحرر للقراءة فقط ويحتفظ بالنص الذي لم يرسل حتى ينسخه.

## ما يجب أن تعرفه

- التحرير المشترك يحفظ التغييرات بنفسه. ويتوقف الخيار `journal` ما دام `sync` موجودا.
- الخادم يقرر من يقرأ ومن يكتب، لكل اتصال. راجع [الأمان](security.md).
- يجب أن تكون نفس المزايا مشغلة عند الجميع. والمحرر الذي يصادف كتلة أو تنسيقا لا يعرفه يصبح للقراءة فقط ولا يكتب شيئا، فلا يضيع شيء مما كتبه الآخرون. وقبل أن تحذف ميزة من تطبيقك، تأكد أنه لا يوجد مستند مشترك يستخدمها.
- إذا غير شخصان نفس السطر في نفس اللحظة، يبقى كلام الاثنين. وعند الشك يظهر السطر مرتين حتى لا يضيع شيء.
- الصفحة التي للقراءة فقط تعرض ما يكتبه الآخرون وقت كتابته.
- إذا حذف شخص كتلة وغيره يكتب فيها، ترجع الكتلة إذا كان المكتوب الجديد 12 حرفا أو أكثر. والأقل من ذلك يحذف معها. ومع Yjs يهتم كل محرر بكلام صاحبه، فلا بد أن يكون كاتبه متصلا وقتها.
- عند العمل عبر خادمك (الخطوات)، قد يضيع الخط العريض أو الرابط من كلمات في سطر قسمه شخص آخر بزر Enter في نفس اللحظة. أما الكلمات فتبقى.
- احفظ نسخة JSON من المستند من وقت لآخر، للبحث والتصدير و[الإصدارات](versions.md).

تعمل [التعليقات](comments.md) مع التحرير المشترك وبدونه.
