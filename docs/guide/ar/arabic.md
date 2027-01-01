# العربية والكتابة من اليمين

العربية مدمجة في المحرر: القوائم، واتجاه كل كتلة، والأرقام، والبحث. وتختلط العربية والإنجليزية في مستند واحد بلا مشكلة.

<!-- demo: arabic -->

## اللغة والاتجاه

```tsx
import { Editor } from "@satrain/react";

<Editor locale="ar" />;
```

تحدد `locale` لغة القوائم واتجاه الإطار. الإنجليزية والعربية مدمجتان.

تعرف كل كتلة اتجاهها من نصها. ويستطيع الناس تحديد اتجاه الكتلة من قائمتها. لتفرض اتجاها واحدا على كل الكتل مرر `dir="rtl"` أو `dir="ltr"`.

في محررات `@satrain/react/profiles` مرر `LOCALES.ar` بدل النص `"ar"`:

```tsx
import { LOCALES } from "@satrain/core";
import { MiniEditor } from "@satrain/react/profiles";

<MiniEditor locale={LOCALES.ar} />;
```

إذا بنيت قوائمك مع `@satrain/core/lean`، استورد `MORE_MESSAGES` منه ثم استدع `editor.t.extend(MORE_MESSAGES);` قبل عرضها. راجع [الأداء](performance.md).

## الأرقام

ترقيم القوائم 1 و2 و3. إذا أردت ١ و٢ و٣ فمرر `numerals="arab"`. النص المخزن لا يتغير.

```tsx
import { Editor } from "@satrain/react";

<Editor locale="ar" numerals="arab" />;
```

## الخطوط

يستخدم المحرر خطوط النظام. اكتب خطا عربيا تحبه بعد الخط اللاتيني، ويختار المتصفح لكل حرف ما يناسبه:

```css
.satrain-root {
  --satrain-font-sans:
    "Inter", "IBM Plex Sans Arabic", system-ui, sans-serif;
}
```

## البحث

يتجاهل البحث التشكيل ويجمع صور الحرف الواحد: البحث عن `محمد` يجد `مُحَمَّد`. والقوائم مثله. راجع [البحث](search.md).

## الصفحات المنشورة

يحتفظ `<Content>` باتجاه كل كتلة. ضع `lang` أيضا حتى تعرف المتصفحات وقارئات الشاشة اللغة:

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const doc: JSONObject;
-->
```tsx
import { Content } from "@satrain/react/ssr";

export const Published = () => (
  <Content content={doc} lang="ar" dir="rtl" />
);
```

## لغة أخرى أو كلمات من عندك

في [اللغات](languages.md) 38 لغة أخرى جاهزة للاستيراد. واللغة كائن من الرسائل، فتستطيع أيضا أن تبدأ من الإنجليزية وتترجم:

```ts
import { type LocaleDefinition, LOCALES } from "@satrain/core";

const german = {
  ...LOCALES.en,
  id: "de",
  messages: {
    ...LOCALES.en.messages,
    "slash.empty": "Nichts gefunden",
  },
} satisfies LocaleDefinition;
```

ضع رمز اللغة في `id` ومرر الكائن إلى المحرر باستخدام `locale={german}`. إذا أردت تغيير بعض كلمات لغة مدمجة، اترك `id` كما هو. مع `satisfies LocaleDefinition` يفحص TypeScript أسماء الحقول ومفاتيح الرسائل أثناء كتابة الكائن.

## ما الذي فحص

التخطيط مفحوص في الاتجاهين بالصور والاختبارات. أما كلمات الواجهة العربية فلم يراجعها محرر لغوي عربي بعد.
