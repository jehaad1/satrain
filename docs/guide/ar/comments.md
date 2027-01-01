# التعليقات

يحدد الناس نصا ويبدؤون سلسلة تعليقات ويرد بعضهم على بعض. لا يحتفظ المستند إلا بعلامة فيها معرف السلسلة، ونص التعليقات في مخزن عندك.

<!-- demo: comments -->

## أضف التعليقات

```tsx
import { createMemoryCommentStore } from "@satrain/core";
import { CommentsPanel, Editor } from "@satrain/react";

const me = { id: "ada", name: "Ada" };
const comments = createMemoryCommentStore({ user: me });

export const Page = () => (
  <Editor preset="blocks" user={me} comments={comments}>
    <CommentsPanel
      users={(id) => (id === me.id ? me : undefined)}
    />
  </Editor>
);
```

حدد نصا واضغط `Mod+Alt+M`، أو استخدم الزر في شريط الأدوات. المخزن المؤقت في الذاكرة للتجربة، ويفرغ بعد إعادة التحميل.

تحول `users` معرف الكاتب إلى اسم وصورة. إذا تركتها، تعرض اللوحة اسم الكاتب المحفوظ مع التعليق. ولا يظهر المعرف إلا إذا لم يحفظ المخزن بيانات الكاتب.

في اللوحة ثلاث قوائم: السلاسل المفتوحة، والمحلولة، والتي حذف نصها. حذف النص لا يحذف النقاش.

اللوحة اختيارية. فإن لم تكن في الصفحة فتح الضغط على نص عليه تعليق السلسلة بجانب الكلمات. ويفتحها `Mod+Alt+M` أيضا إذا كان المؤشر داخل ذلك النص. ويعرض زر فوق النص عدد السلاسل المفتوحة ويفتح قائمتها كلها. ضعه في مكان آخر بـ `<CommentsButton />`.

وفي قائمة الكتلة أيضا "تعليق". يكون التعليق على السطر على كلماته، وعلى الصورة أو الجدول كاملا مع علامة صغيرة في زاويته. والخلايا المحددة في الجدول لها سلسلة واحدة، من شريط أدواتها.

عند كتابة `@` في تعليق تظهر أسماء الخيار `mentions` في المحرر. وبدون هذا الخيار يظهر كل من في المستند الآن وكل من علق عليه.

## في غرفة

تأتي الغرفة من `useRoom` بمخزنها. فتعمل التعليقات بلا أي خيار، وتصل إلى الجميع كما يصل النص، وتعمل بلا اتصال، وتبقى بعد إعادة التحميل:

```tsx
import { useRoom } from "@satrain/collab";
import { Editor } from "@satrain/react";

export function Shared({
  me,
}: {
  me: { id: string; name: string };
}) {
  const sync = useRoom({ room: "launch-plan", user: me });
  return <Editor sync={sync} user={me} />;
}
```

لكل من في الغرفة أن يكتب ويرد ويحل السلسلة، ولا يعدل التعليق أو يحذفه إلا كاتبه. يحدد هذا ما تعرضه الشاشة فقط. إن وجب على خادمك منع شيء فعليه أن يفحص التغييرات بنفسه.

مرر `comments` إلى المحرر لتستخدم مخزنك، أو `comments: false` إلى الغرفة لإيقافها. و`yjsCommentStore({ doc, user })` هو المخزن نفسه لمستند Yjs عندك.

## مخزن من عندك

يحتفظ المخزن بالسلاسل ويخبر المحرر عندما تتغير:

<!-- host:
import type { Comment } from "@satrain/core";
import type { Thread } from "@satrain/core";
declare const http: { post<T>(path: string, body?: unknown): Promise<T>; patch<T>(path: string, body?: unknown): Promise<T>; del(path: string): Promise<void> };
declare const onThreads: (docId: string, listener: (threads: readonly Thread[]) => void) => void;
declare const role: "reader" | "writer";
-->
```ts
import {
  type CommentStore,
  createStore,
  type Thread,
} from "@satrain/core";

export function commentsOf(docId: string): CommentStore {
  const threads = createStore<readonly Thread[]>([]);
  const path = `/api/docs/${docId}/threads`;
  onThreads(docId, (next) => threads.set(next));
  return {
    threads,
    create: (input) => http.post<Thread>(path, input),
    reply: (threadId, body) =>
      http.post<Comment>(`${path}/${threadId}`, { body }),
    edit: (threadId, id, body) =>
      http.patch(`${path}/${threadId}/${id}`, { body }),
    delete: (threadId, id) =>
      http.del(
        id ? `${path}/${threadId}/${id}` : `${path}/${threadId}`,
      ),
    resolve: (threadId, resolved) =>
      http.patch(`${path}/${threadId}`, { resolved }),
    can: (action) =>
      role === "writer" ||
      action === "create" ||
      action === "reply",
  };
}
```

تمثل `onThreads` ما يستخدمه خادمك لإرسال التغييرات: socket أو استعلام حي أو مؤقت.

- استدع `threads.set` بقائمة جديدة بعد كل تغيير، وبعد تغييراتك أنت أيضا.
- تضاف العلامة بعد أن تنتهي `create`. وإذا فشلت فلا يبقى شيء في النص.
- نص التعليق مستند صغير. اعرضه بـ `<Content preset="comment">`.
- تخفي `can` الأزرار. وعلى خادمك أن يفحص نفس الصلاحيات من جديد.

## تعليق بلا تعديل

```tsx
import { createMemoryCommentStore } from "@satrain/core";
import { Editor } from "@satrain/react";

const me = { id: "ada", name: "Ada" };
const comments = createMemoryCommentStore({ user: me });

<Editor preset="blocks" mode="commentOnly" user={me} comments={comments} />;
```

يستطيع الناس القراءة والتحديد والتعليق، ولا يستطيعون تغيير النص. علامة السلسلة الجديدة تغيير في المستند أيضا، فيجب أن يقبل خادمك هذا التغيير ممن يحق له التعليق فقط، ولا يقبل منه غيره.

## من الكود

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
editor.on("commentClick", (event) => console.log(event));
console.log(editor.comments.orphans());
```

يستطيع `editor.comments` أيضا إنشاء سلسلة على التحديد، ومعرفة مكان السلسلة، وإزالة علامتها. ويعرض `editor.comments.open(threadId)` سلسلة بعينها، مثلا من رابط في رسالة، ويطلب `request({ blockId })` تعليقا على كتلة.

## النسخ والتصدير

لا تنتقل السلاسل مع النص المنسوخ، ولا تظهر علاماتها في الملفات المصدرة. وإضافة تعليق أو حله ليس جزءا من التراجع.
