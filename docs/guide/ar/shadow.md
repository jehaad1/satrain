# المحرر في ShadowJS وDusk

استخدم `Editor` للواجهة الكاملة و`Content` لعرض مستند و`HeadlessEditor` لحقل صغير تصمم أزراره بنفسك. عند تشغيل الواجهة الكاملة، يحمل المتصفح React وReact DOM معها.

في تطبيق ShadowJS يعمل على Node 22.12 أو أحدث، استخدم الإصدار نفسه من `@shadow-js/core` و`@shadow-js/web` وإضافة Vite بدءا من 1.3.0.

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

## Vite

أضف `shadow()` من `@shadow-js/vite` إلى إضافات Vite. في tsconfig.json اضبط `jsx` على `preserve` و`jsxImportSource` على `@shadow-js/web`. ضع `<div id="app"></div>` فارغا في الصفحة.

```tsx
/** @jsxImportSource @shadow-js/web */
// src/main.tsx
import { useSignal } from "@shadow-js/core";
import { render } from "@shadow-js/web";
import type { SatrainEditor } from "@satrain/core";
import { Editor, useEditorState } from "@satrain/shadow";

function Note() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [locked, lock] = useSignal(false);
  const words = useEditorState(editor, (e) => e.stats().words);
  return (
    <main>
      <button type="button" onClick={() => lock(!locked())}>
        {locked() ? "تحرير" : "للقراءة فقط"}
      </button>
      <Editor locale="ar" editor={receive} mode={locked() ? "readOnly" : "edit"}
        content="ملاحظتي الأولى" contentType="text" />
      <output>عدد الكلمات {words() ?? 0}</output>
    </main>
  );
}

const host = document.getElementById("app");
if (host) render(() => <Note />, host);
```

يجلب المحرر أنماطه تلقائيا. تقبل خيارات المظهر مثل `theme` و`toolbar` وكذلك `mode` و`locale` إشارات أو تعبيرات JSX. عند تغييرها يبقى التحديد وسجل التراجع كما هما. اختر الإعداد والمزايا عند إنشاء المحرر.

يقرأ كل من `Editor` و`HeadlessEditor` قيمة `content` مرة واحدة حتى لو مررت إشارة. تغيير الإشارة لاحقا لا يغير النص. لاستبدال المستند استخدم `editor()?.setContent(next)`.

تستقبل دالة `editor` المحرك ثم تستقبل `null` عند إزالة المكون. استخدم `onMount` لنقل التركيز إلى المحرر و`onChange` [لحفظ المستند](saving.md). ضع المكون داخل `ErrorBoundary` من ShadowJS للتعامل مع أخطاء التنزيل أو بدء التشغيل.

تقبل `useEditorState` المحرر أو إشارة تحمله. اقرأ النتيجة كدالة. ترجع `undefined` إلى أن يصبح المحرر جاهزا. إذا لم تقرأ النتيجة فلن تعمل دالة الاختيار أثناء الكتابة. اختر قيمة واحدة مثل `e.activeState().canUndo`. المقارنة الافتراضية هي `Object.is`. يمكنك تمرير دالة ثالثة لمقارنة المصفوفات أو الكائنات.

## Dusk

لعرض الصفحة بالعربية، مرر `locale="ar"` إلى `Editor` على الخادم وفي المتصفح. يحدد هذا الخيار لغة النص في HTML واتجاهه الافتراضي حتى قبل تشغيل المحرر. استورد ملف الأنماط مع الصفحة لتبقى المسافات نفسها عند تشغيل المحرر. استخدم `styles={false}` لتجنب تحميل الملف مرتين.

```tsx
/** @jsxImportSource @shadow-js/web */
// src/routes/note.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/shadow";

export default function Note() {
  return <Editor preset="document" locale="ar" styles={false}
    content="مسودة اليوم" contentType="text" />;
}
```

يتولى Dusk ربط الصفحة بالمتصفح. تبقى المعاينة إلى أن يصبح المحرر جاهزا. مرر المستند واللغة والخيارات نفسها على الخادم وفي المتصفح. يعمل مستند JSON المحفوظ من دون DOM. إذا كان لديك HTML فحوله أولا إلى JSON في بيئة يتوفر فيها DOM.

## عرض مستند

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Content } from "@satrain/shadow";

export function Preview(props: { doc: JSONObject }) {
  return <Content lang="ar" dir="rtl" content={props.doc} scale="page" />;
}
```

يستخدم `Content` المحرك لتنظيف المستند وعرضه على الخادم وفي المتصفح من دون إنشاء محرر أو تحميل React. يمكنك تمرير محرك مخصص عبر `engine`.

## شريط أدوات من تصميمك

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import { useSignal } from "@shadow-js/core";
import type { SatrainEditor } from "@satrain/core";
import { HeadlessEditor, useEditorState } from "@satrain/shadow/headless";

export function Reply() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const undo = useEditorState(editor, (e) => e.activeState().canUndo);
  return (
    <section>
      <button type="button" disabled={!undo()} onClick={() => editor()?.commands.undo()}>
        تراجع
      </button>
      <HeadlessEditor locale="ar" preset="comment" editor={receive} />
    </section>
  );
}
```

يربط المدخل `headless` المحرك بحقل الكتابة في المتصفح من دون React. اختر `inline` أو `mini` وهو الافتراضي أو `comment` أو `chat`. لا يشمل أشرطة أدوات أو قوائم أو واجهات قواعد بيانات أو خدمة لإرسال الرسائل. استخدم `Content` لعرض الرسائل فوق الحقل.
