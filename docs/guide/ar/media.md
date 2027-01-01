# الوسائط والرفع والتضمين

يستطيع الناس إضافة الصور والفيديو والصوت والملفات، وعرض صفحات من مواقع أخرى. وأنت تقرر أين تذهب الملفات وأي المواقع مسموح.

<!-- demo: media -->

## الرفع

تحتاج الملفات مكانا تذهب إليه. أعط المحرر uploader. يوقع خادمك الطلب، ثم يرسل المتصفح الملف إلى التخزين مباشرة:

```tsx
import { createEndpointUploader } from "@satrain/core";
import { Editor } from "@satrain/react";

const uploader = createEndpointUploader({
  endpoint: "/api/uploads",
});

export const Page = () => (
  <Editor preset="blocks" uploader={uploader} />
);
```

بعدها يستطيع الناس اللصق أو الإفلات أو اختيار الملفات. لكل ملف مؤشر تقدم، والرفع الفاشل يعاد. وبلا uploader تحفظ الملفات داخل المستند نفسه: الصور (وتصغر الكبيرة منها)، والفيديو والصوت وبقية الملفات حتى 8 MB. هذا مناسب للتجربة وللمستندات الصغيرة. ولمنع الملفات استخدم `uploader={false}`.

يستقبل المسار عندك الاسم والنوع والحجم و`key` آمنا للملف. ويجيب بـ `url` الذي يرسل المتصفح الملف إليه، و`publicUrl` الذي يوضع في المستند. جهة الخادم في [الرفع إلى R2](../../recipes/uploads-r2.md).

### الحجم والنوع

```tsx
import { createEndpointUploader } from "@satrain/core";

export const uploader = createEndpointUploader({
  endpoint: "/api/uploads",
  limits: {
    image: {
      maxBytes: 5_000_000,
      accept: ["image/png", "image/jpeg"],
    },
  },
});
```

بلا حدود من عندك تصل الصورة إلى 25 ميجابايت، والفيديو إلى 500، والصوت وبقية الملفات إلى 100. يقرأ المحرر بايتات الملف ليعرف نوعه ولا يثق بالاسم. وعلى خادمك أن يفحص مرة أخرى.

### طريقة إرسال خاصة وملفات خاصة

الـ uploader كائن عادي، فتستطيع كتابته بنفسك. لا يحتاج إلا `sign`. وتستبدل `upload` طريقة إرسال الملف، وتعطي `resolveUrl` عنوانا جديدا للملف الخاص كلما عرض:

<!-- host:
import type { SignedUpload, UploadMeta } from "@satrain/core";
declare const api: { sign(meta: UploadMeta): Promise<SignedUpload>; signedGet(src: string): Promise<{ url: string; expiresAt: number }> };
-->
```ts
import type { Uploader } from "@satrain/core";

export const uploader: Uploader = {
  sign: (meta) => api.sign(meta),
  resolveUrl: (src) => api.signedGet(src),
};
```

يحتفظ المستند بالعنوان الثابت، لا بالعنوان الذي تنتهي مدته. و«نسخ الرابط» ينسخ الثابت أيضا: فالآخر يفتح الملف لكل من يصل إليه، ثم يتوقف بعد وقت قصير.

## الصور

اسحب حافة الصورة لتغيير حجمها. وفي شريط الأدوات المحاذاة والنص البديل والتعليق تحتها. لتطلب نصا بديلا:

```tsx
import { Editor } from "@satrain/react";

<Editor
  preset="blocks"
  features={{ image: { requireAlt: true } }}
/>;
```

## التضمين

الصق رابطا من YouTube أو Vimeo أو Loom أو غيرها واختر تضمين. حتى لا يحمل شيء من الموقع الآخر قبل أن يضغط الشخص تشغيل:

```tsx
import { Editor } from "@satrain/react";

<Editor
  preset="blocks"
  features={{
    embed: { clickToLoad: true, allowHosts: ["maps.example.com"] },
  }}
/>;
```

لا تظهر داخل الصفحة إلا المواقع المعروفة والمواقع التي تسمح بها. عند الضغط على تشغيل يظهر المحتوى في مكانه حتى في وضع القراءة فقط. ويفتح الرابط الموقع في صفحة منفصلة.

عند العرض الثابت في `<Content>`، مرر في `engine` محركا أنشأته باستخدام `createContentEngine({ preset: "blocks", features: { embed: { clickToLoad: true } } })`. يظهر الرابط فقط كما في `getHTML()`. هذا الخيار يخص العرض ولا يحفظ في المستند.

## الإشارات المرجعية

تعرض الإشارة المرجعية عنوان صفحة وصورتها. لا يستطيع المتصفح قراءة المواقع الأخرى، فيقرؤها خادمك:

```tsx
import type { BookmarkResolver } from "@satrain/core";
import { Editor } from "@satrain/react";

const resolve: BookmarkResolver = async (url, { signal }) => {
  const res = await fetch("/api/bookmark", {
    method: "POST",
    body: JSON.stringify({ url }),
    signal,
  });
  return res.ok ? await res.json() : null;
};

export const Page = () => (
  <Editor preset="blocks" bookmarkResolver={resolve} />
);
```

أعد `title` و`description` و`image` و`favicon` و`siteName`، أو ما يتوفر منها. ومع `null` تعرض البطاقة العنوان فقط.

على الخادم افحص العنوان بـ `isPublicFetchUrl` أولا، حتى لا يجعله أحد يقرأ جهازا داخليا. راجع [الأمان](security.md).

## الرفع والحفظ

الملف الذي لم يكتمل رفعه له مكان محجوز في المستند. ويسأل المتصفح قبل إغلاق الصفحة ما دام الرفع جاريا. ليكمل الرفع بعد إعادة التحميل راجع [الحفظ والاستعادة](saving.md).
