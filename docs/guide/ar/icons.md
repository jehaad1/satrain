# الأيقونات والمكونات

لكل أيقونة في المحرر اسم. أعط الاسم رسما آخر فيتغير في شريط الأدوات والقوائم وكل مكان يظهر فيه.

## أيقوناتك

```tsx
import { type EditorIcons, Editor } from "@satrain/react";
import type { SVGProps } from "react";

const Bin = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" {...props}>
    <title>Bin</title>
    <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13" />
  </svg>
);

const icons: EditorIcons = {
  trash: Bin,
  plus: "M12 5v14M5 12h14",
};

export const Page = () => <Editor preset="blocks" icons={icons} />;
```

القيمة واحد من اثنين:

- **مكون** يأخذ خصائص SVG المعتادة. أيقونات Lucide وPhosphor وTabler وEnliven تعمل كما هي: `trash: Trash2`.
- **مسار** مكتوب كنص على شبكة 24 في 24. يرسم كخط بلون بقية الأيقونات وسماكتها. وما بعد العلامة `|` يرسم ممتلئا: `"M4 6h16|M4 12h2v2H4z"`.

الأيقونة التي لا تذكرها تبقى برسمها المدمج. ضع الكائن خارج المكون، أو استخدم memo.

مع العنصر المخصص وShadowJS وExpo تأخذ `icons` مسارات:

```ts
import { mountEditor } from "@satrain/element";

const place = document.querySelector("#editor");
if (place instanceof HTMLElement)
  mountEditor(place, { icons: { plus: "M12 5v14M5 12h14" } });
```

## الأسماء

- النص: `bold` و`italic` و`underline` و`strike` و`code` و`highlight` و`text-color` و`palette` و`font` و`font-size` و`subscript` و`superscript` و`clear-format` و`eraser` و`link` و`unlink` و`external-link`
- الكتل: `paragraph` و`heading` و`heading-2` و`heading-3` و`list-bullet` و`list-ordered` و`list-check` و`toggle` و`quote` و`callout` و`code-block` و`divider` و`columns` و`columns-3` و`columns-4` و`math` و`toc` و`page-break`
- المكان: `align-start` و`align-center` و`align-end` و`align-justify` و`indent` و`outdent` و`width-full` و`arrow-up` و`arrow-down` و`arrow-left` و`arrow-right`
- الجداول: `table` و`rows` و`row-above` و`row-below` و`row-delete` و`column-before` و`column-after` و`column-delete` و`column-wider` و`column-narrower` و`columns-even` و`header-row` و`header-column` و`merge` و`split` و`sort` و`sort-asc` و`sort-desc`
- الوسائط: `image` و`video` و`audio` و`file` و`caption` و`alt` و`upload` و`download`
- قواعد البيانات: `database` و`board` و`calendar` و`gallery` و`timeline` و`chart` و`filter` و`eye` و`star`، و`field-` مع نوع الحقل مثل `field-date`
- الذكاء الاصطناعي: `sparkles`، و`ai-` مع معرف الإجراء مثل `ai-rewrite` و`ai-send` و`ai-stop`
- غيرها: `undo` و`redo` و`comment` و`search` و`plus` و`x` و`check` و`more` و`grip` و`copy` و`trash` و`pencil` و`refresh` و`lock` و`unlock` و`history` و`globe` و`sun` و`moon` و`chevron-down` و`chevron-left` و`chevron-right` و`keyboard-hide`

النوع `EditorIcons` يعرف هذه الأسماء، فالاسم الخاطئ خطأ في الأنواع. والأسهم وكل أيقونة لها اتجاه تنعكس في العربية، وأيقوناتك كذلك.

## الأيقونات نفسها في أزرارك

```tsx
import { Icon } from "@satrain/react";

export const Undo = () => (
  <button type="button" aria-label="Undo">
    <Icon name="undo" mirror />
  </button>
);
```

داخل المحرر ترسم أيقونتك إن أعطيتها. و`mirror` يعكسها في الصفحات التي تقرأ من اليمين إلى اليسار.

## الحجم والسماكة

```css
.satrain-root .satrain-icon {
  inline-size: 18px;
  block-size: 18px;
  stroke-width: 1.5;
}
```

## استبدل جزءا كاملا

تأخذ `components` مكونا من عندك لأي جزء من الواجهة. والقيمة `null` تحذف الجزء:

```tsx
import {
  Editor,
  type EditorComponents,
  StatusBar,
} from "@satrain/react";

const components: EditorComponents = {
  StatusBar: () => (
    <footer>
      <StatusBar />
      <a href="/help">Help</a>
    </footer>
  ),
  BlockHandle: null,
};

export const Page = () => (
  <Editor preset="blocks" statusBar components={components} />
);
```

يظهر مكونك في مكان الجزء المدمج، وفقط عندما يكون ذلك الجزء مفعلا. ويقرأ المحرر عبر `useEditorContext()`. والأجزاء المدمجة متاحة للاستيراد، فيمكن أن يكون مكونك إطارا حول واحد منها.

| المكان | الأسماء |
| --- | --- |
| حول النص | `Toolbar` و`StatusBar` و`FindBar` و`MobileToolbar` و`Notices` و`Together` |
| عند الكلمات المحددة | `BubbleToolbar` و`LinkPopover` و`CommentPopover` و`ThreadPopover` |
| أثناء الكتابة | `SlashMenu` و`InlineMenu` و`UrlPasteMenu` و`UrlPrompt` |
| بجانب الكتلة | `BlockHandle` و`BlockMenu` و`BlockTools` و`BlockThreads` و`ColumnLine` |
| على جدول أو صورة | `TableControls` و`TableGrips` و`MediaControls` و`UploadTray` |
| النوافذ والأزرار | `CommandPalette` و`ShortcutsDialog` و`CommentsButton` |

الجزء الذي تستبدله عليك أن تجعله يعمل بلوحة المفاتيح وقارئ الشاشة.

## التالي

- في [شريط الأدوات والقوائم](toolbar.md) تضيف الأزرار وتحذفها وترتبها بلا مكون من عندك
- [التنسيق](styling.md)
