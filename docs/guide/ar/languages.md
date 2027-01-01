# اللغات

يتحدث المحرر العربية والإنجليزية من البداية. وفي الحزمة `@satrain/locales` لغات أخرى عددها 38، وتستطيع كتابة لغتك.

```sh
npm install @satrain/locales
```

## لغة واحدة

كل لغة تستورد وحدها، فلا تحمل صفحتك إلا ما تذكره:

```tsx
import { fr } from "@satrain/locales/fr";
import { Editor } from "@satrain/react";

export const Page = () => <Editor locale={fr} />;
```

اسم الاستيراد هو رمز اللغة بلا الشرطة: `ptBR` من `/pt-BR`، و`zhCN` من `/zh-CN`.

## لغة الزائر

تجلب `loadLocale` اللغة حسب رمزها:

```tsx
import { type LocaleDefinition, LOCALES } from "@satrain/core";
import { loadLocale } from "@satrain/locales";
import { Editor } from "@satrain/react";
import { useEffect, useState } from "react";

export function Page() {
  const [locale, setLocale] = useState<LocaleDefinition>(LOCALES.en);
  useEffect(() => {
    loadLocale(navigator.language).then(setLocale, console.error);
  }, []);
  return <Editor locale={locale} />;
}
```

تحتفظ المنطقة بأرقامها وتواريخها: `fr-CA` فرنسية بتواريخ كندا. و`zh-HK` صينية تقليدية، و`no` نرويجية. وإذا لم تكن اللغة في الحزمة تظهر الإنجليزية.

تغيير `locale` يبدل لغة المحرر المفتوح في مكانه، ويبقى النص والتحديد وسجل التراجع.

## قائمة اختيار

في `LOCALE_LIST` رمز كل لغة واسمها واتجاهها، ولا تحمل الكلمات معها:

```tsx
import { LOCALE_LIST } from "@satrain/locales";

export const Picker = ({ pick }: { pick(id: string): void }) => (
  <select aria-label="Language" onChange={(e) => pick(e.target.value)}>
    {LOCALE_LIST.map(({ id, name }) => (
      <option key={id} value={id} lang={id}>
        {name}
      </option>
    ))}
  </select>
);
```

## غير بعض الكلمات

```ts
import type { LocaleDefinition } from "@satrain/core";
import { fr } from "@satrain/locales/fr";

export const ours: LocaleDefinition = {
  ...fr,
  messages: { ...fr.messages, "editor.placeholder": "Cher journal" },
};
```

يكمل محرر الكود أسماء الرسائل. والرسالة الناقصة تظهر بالإنجليزية.

## لغة من عندك

أعط اللغة `id` واتجاها ورسائلها. واللغة الكاملة فيها كل مفاتيح `LOCALES.en`:

```ts
import type { LocaleDefinition } from "@satrain/core";

export const eo: LocaleDefinition = {
  id: "eo",
  dir: "ltr",
  messages: {
    "mark.bold": "Grasa",
    "mark.italic": "Kursiva",
  },
};
```

الكلمات التي فيها عدد تتبع قواعد الجمع في اللغة: `"{count, plural, one {# vorto} other {# vortoj}}"`.

## اللغات المتوفرة

العربية والإنجليزية والإسبانية والإندونيسية والأوردية والأوكرانية والإيطالية والبرتغالية (البرازيل والبرتغال) والبلغارية والبنغالية والبولندية والتايلاندية والتركية والتشيكية والدنماركية والروسية والرومانية والسلوفاكية والسويدية والصربية والصينية (المبسطة والتقليدية) والعبرية والفارسية والفرنسية والفنلندية والفيتنامية والكتالونية والكرواتية والكورية والليتوانية والماليزية والمجرية والنرويجية والهندية والهولندية واليابانية واليونانية والألمانية.

العربية والعبرية والفارسية والأوردية تعكس الواجهة كلها. راجع [العربية والكتابة من اليمين](arabic.md).

كل رسالة موجودة في كل لغة، وتفحص الاختبارات الجمع والأسماء داخلها. لكن متحدثا أصليا بكل لغة لم يراجع الكلمات بعد. ونرحب بأي كلمة أفضل.
