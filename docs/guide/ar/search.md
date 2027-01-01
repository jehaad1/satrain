# البحث

يعمل البحث والاستبدال على المستند لا على الصفحة. يجد النص داخل الأقسام المطوية، وبالعربية مع التشكيل وبدونه، وتستطيع تشغيله من الكود.

<!-- demo: search -->

## شريط البحث

يفتحه `Mod+F` ما دام المؤشر داخل النص. فيه خيارات لحالة الأحرف والكلمة الكاملة والتعابير النمطية (regular expressions)، ويستبدل نتيجة واحدة أو كل النتائج. استبدال الكل خطوة تراجع واحدة.

الشريط موجود في المحرر الكامل. أما المحرر الصغير من `/profiles` فيحتاج خدمة البحث:

```tsx
import { searchService } from "@satrain/core";
import { ArticleEditor } from "@satrain/react/profiles";

const services = { search: searchService };

export const Page = () => <ArticleEditor services={services} />;
```

لتترك `Mod+F` للمتصفح مرر `findShortcut="native"`.

## من الكود

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
const { total } = editor.search.setQuery({
  term: "color",
  mode: "wholeWord",
});
console.log(total);
editor.search.next();
editor.search.setReplacement({ text: "paint" });
const { replaced, skipped } = editor.search.replaceAll();
editor.search.clear();
```

- قيمة `mode` هي `literal` أو `wholeWord` أو `wildcard` أو `regex`.
- لا تهم حالة الأحرف حتى تشغل `caseSensitive`.
- يبحث `scope: { block: id }` في كتلة واحدة.
- تذكر `skipped` النتائج التي لم تستبدل، مثلا داخل كتلة مقفلة.

التعبير النمطي الذي يكتبه شخص لا يجمد الصفحة. يعمل على محرك زمنه خطي، ولذلك لا يدعم look-around ولا back references.

## العربية

يتجاهل البحث التشكيل ويجمع صور الحرف الواحد، فيجد `احمد` كلمة `أَحْمَد`. ولبحث مطابق تماما:

```ts
editor.search.setQuery({
  term: "أحمد",
  ignoreDiacritics: false,
  arabicFolding: "off",
});
```

## رابط إلى موضع

يفتح `#<block id>?hl=<word>` المستند عند كتلة ويعلم كلمة فيها:

```ts
const { found } = editor.search.openLink(location.hash);
```

في الصفحة المنشورة يحمل كل عنوان معرفه، فيقود `#<block id>` إلى العنوان هناك بلا أي سكربت.

## البحث في مستندات كثيرة

خزن النص العادي لكل مستند بجانبه، ودع قاعدة بياناتك تبحث فيه:

```ts
const text = editor.getText();
```

وعلى الخادم يعطيك `engine.toText(json)` نفس النص. راجع [المحتوى](content.md).
