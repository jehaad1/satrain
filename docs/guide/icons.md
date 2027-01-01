# Icons and components

Every icon of the editor has a name. Give a name another drawing, and it changes in the toolbar, the menus and everywhere else it appears.

## Your own icons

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

A value is one of two things:

- **A component** that takes the usual SVG props. Icons from Lucide, Phosphor, Tabler or Enliven fit as they are: `trash: Trash2`.
- **A path** as text, on a grid of 24 by 24. It is drawn as a line in the color and weight of the others. What comes after a `|` is filled: `"M4 6h16|M4 12h2v2H4z"`.

An icon you leave out keeps the built-in drawing. Keep the object outside the component, or memoize it.

With the custom element, ShadowJS and Expo, `icons` takes paths:

```ts
import { mountEditor } from "@satrain/element";

const place = document.querySelector("#editor");
if (place instanceof HTMLElement)
  mountEditor(place, { icons: { plus: "M12 5v14M5 12h14" } });
```

## Names

- Text: `bold`, `italic`, `underline`, `strike`, `code`, `highlight`, `text-color`, `palette`, `font`, `font-size`, `subscript`, `superscript`, `clear-format`, `eraser`, `link`, `unlink`, `external-link`
- Blocks: `paragraph`, `heading`, `heading-2`, `heading-3`, `list-bullet`, `list-ordered`, `list-check`, `toggle`, `quote`, `callout`, `code-block`, `divider`, `columns`, `columns-3`, `columns-4`, `math`, `toc`, `page-break`
- Place: `align-start`, `align-center`, `align-end`, `align-justify`, `indent`, `outdent`, `width-full`, `arrow-up`, `arrow-down`, `arrow-left`, `arrow-right`
- Tables: `table`, `rows`, `row-above`, `row-below`, `row-delete`, `column-before`, `column-after`, `column-delete`, `column-wider`, `column-narrower`, `columns-even`, `header-row`, `header-column`, `merge`, `split`, `sort`, `sort-asc`, `sort-desc`
- Media: `image`, `video`, `audio`, `file`, `caption`, `alt`, `upload`, `download`
- Databases: `database`, `board`, `calendar`, `gallery`, `timeline`, `chart`, `filter`, `eye`, `star`, and `field-` with the kind of field, such as `field-date`
- AI: `sparkles`, and `ai-` with the id of the action, such as `ai-rewrite`, `ai-send`, `ai-stop`
- Everything else: `undo`, `redo`, `comment`, `search`, `plus`, `x`, `check`, `more`, `grip`, `copy`, `trash`, `pencil`, `refresh`, `lock`, `unlock`, `history`, `globe`, `sun`, `moon`, `chevron-down`, `chevron-left`, `chevron-right`, `keyboard-hide`

`EditorIcons` has these names, so a wrong one is a type error. Arrows and other icons with a direction turn around in Arabic, yours too.

## The same icons in your own buttons

```tsx
import { Icon } from "@satrain/react";

export const Undo = () => (
  <button type="button" aria-label="Undo">
    <Icon name="undo" mirror />
  </button>
);
```

Inside an editor it draws your icon when you gave one. `mirror` turns it around in a page that reads from right to left.

## Size and weight

```css
.satrain-root .satrain-icon {
  inline-size: 18px;
  block-size: 18px;
  stroke-width: 1.5;
}
```

## Replace a whole part

`components` takes a component of yours for each part of the interface. `null` leaves a part out:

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

Your component stands where the built-in one would, and only while that part is on. It reads the editor with `useEditorContext()`. The built-in parts are exported, so yours can be a frame around one of them.

| Where | Names |
| --- | --- |
| Around the text | `Toolbar`, `StatusBar`, `FindBar`, `MobileToolbar`, `Notices`, `Together` |
| At the selected words | `BubbleToolbar`, `LinkPopover`, `CommentPopover`, `ThreadPopover` |
| While typing | `SlashMenu`, `InlineMenu`, `UrlPasteMenu`, `UrlPrompt` |
| Beside a block | `BlockHandle`, `BlockMenu`, `BlockTools`, `BlockThreads`, `ColumnLine` |
| On a table or a picture | `TableControls`, `TableGrips`, `MediaControls`, `UploadTray` |
| Dialogs and buttons | `CommandPalette`, `ShortcutsDialog`, `CommentsButton` |

A part you replace is yours to make work with a keyboard and a screen reader.

## Next

- [Toolbar and menus](toolbar.md) adds, removes and orders buttons without a component of your own
- [Styling](styling.md)
