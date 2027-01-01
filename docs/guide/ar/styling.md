# التنسيق

شكل المحرر يأتي من متغيرات CSS. غير بعضها ويتبعها المحرر كله، في الوضع الفاتح والداكن.

<!-- demo: styling -->

## الألوان والخط والزوايا

ضع المتغيرات على `.satrain-root`، أو على محرر واحد عبر `className` أو `style`:

```css
.satrain-root {
  --satrain-accent: #2c6e63;
  --satrain-font-sans: "Inter", system-ui, sans-serif;
  --satrain-radius-md: 6px;
  --satrain-content-width: 720px;
}
```

تجد كل متغير وقيمته الافتراضية في [كل متغيرات التنسيق](../../generated/reference/tokens.md). تباين الألوان المدمجة مفحوص. افحص تباين ألوانك.

## الفاتح والداكن

```tsx
import { Editor } from "@satrain/react";

<Editor theme="system" />;
```

قيمة `theme` هي `light` أو `dark` أو `system`. وبدونها يتبع المحرر إعداد النظام.

اللون الذي تضعه يسري على الاثنين. لتعطي الوضع الداكن قيمته الخاصة، اكتبها مرتين، مرة لكل طريق يوصل إليه:

```css
.satrain-root[data-satrain-theme="dark"] {
  --satrain-accent: #7ad1b4;
}
@media (prefers-color-scheme: dark) {
  .satrain-root:not([data-satrain-theme="light"]) {
    --satrain-accent: #7ad1b4;
  }
}
```

الصفحة حول المحرر لك. اجعلها تتبع النظام أيضا، وإلا بقيت بيضاء حول محرر داكن. والهاتف يعرض لون الصفحة خلف الساعة أيضا:

```css
:root {
  color-scheme: light dark;
}
```

إن كان في تطبيقك مفتاح خاص به، فاضبط `color-scheme` وخلفية `html` مع `theme`.

## الحجم والعرض والإطار

```tsx
import { Editor } from "@satrain/react";

<Editor width="wide" frame="none" />;
```

- قيمة `width` هي `narrow` أو `default` أو `wide` أو `full`. وهي تحد طول السطر لا المحرر.
- يزيل `frame="none"` الحد الخارجي، لمحرر هو جزء من صفحتك.
- تحدد `--satrain-control-sm` و`-md` و`-lg` ارتفاع عناصر التحكم. وعلى شاشة اللمس يرفعها المحرر إلى 44 بكسل على الأقل.

## أسماء الأصناف وTailwind

كل جزء يقبل أصنافك:

```tsx
import { Editor } from "@satrain/react";

<Editor
  classNames={{ content: "max-w-3xl", toolbar: "border-0" }}
/>;
```

الأجزاء هي `root` و`editor` و`toolbar` و`content` و`statusBar` و`bubble` و`slash` و`blockMenu` و`handle` و`mobileToolbar`.

الأنماط داخل طبقة CSS اسمها `satrain`، فتغلبها أصنافك بلا `!important`. وبعض ملفات الـ reset تلغي شكل القوائم والعناوين. راجع [التعايش مع أنماط الصفحة](../../recipes/host-css.md).

## الخطوط

اعرض خطك الخاص في قائمة الخطوط. يحمله المحرر ويعرض الخط البديل حتى يصل:

```tsx
import { Editor } from "@satrain/react";

const fonts = {
  brand: {
    label: "Brand",
    name: "Brand Sans",
    src: ["/fonts/brand.woff2"],
    fallback: "Georgia, serif",
  },
};

export const Page = () => (
  <Editor
    preset="document"
    fonts={fonts}
    features={{
      fontFamily: { families: ["sans", "serif", "mono", "brand"] },
    }}
  />
);
```

## اعزل أنماط الصفحة

إذا كانت أنماط الصفحة تفسد المحرر ولا تستطيع تغييرها، فضعه داخل shadow root:

```tsx
import css from "@satrain/styles/satrain.css?inline";
import { Editor } from "@satrain/react";

<Editor shadow={{ styles: [css] }} />;
```

الإضافة `?inline` طريقة Vite للحصول على ملف الأنماط كنص. ولأدوات البناء الأخرى طرقها.

## غير الأجزاء نفسها

لإضافة أزرار أو نقل قوائم أو استبدال جزء كامل، راجع [شريط الأدوات والقوائم](toolbar.md).
