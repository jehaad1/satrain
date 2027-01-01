# Arabic and right to left

Arabic is built in: the menus, the direction of each block, the digits and the search. Arabic and English mix freely in one document.

<!-- demo: arabic -->

## Language and direction

```tsx
import { Editor } from "@satrain/react";

<Editor locale="ar" />;
```

`locale` sets the language of the menus and the direction of the frame. English and Arabic are built in.

Each block finds its own direction from its text. People can also set the direction of a block in its menu. To force one for all blocks, pass `dir="rtl"` or `dir="ltr"`.

For `@satrain/react/profiles`, pass the Arabic locale object instead of the string `"ar"`:

```tsx
import { LOCALES } from "@satrain/core";
import { MiniEditor } from "@satrain/react/profiles";

<MiniEditor locale={LOCALES.ar} />;
```

For custom menus with `@satrain/core/lean`, import `MORE_MESSAGES` from that entry and call `editor.t.extend(MORE_MESSAGES);` before rendering them. See [Performance](performance.md).

## Digits

Numbers in lists are 1, 2, 3. For ١، ٢، ٣ pass `numerals="arab"`. The stored text does not change.

```tsx
import { Editor } from "@satrain/react";

<Editor locale="ar" numerals="arab" />;
```

## Fonts

The editor uses the fonts of the system. Name an Arabic font you like after the Latin one, and the browser picks per letter:

```css
.satrain-root {
  --satrain-font-sans:
    "Inter", "IBM Plex Sans Arabic", system-ui, sans-serif;
}
```

## Search

Find ignores diacritics and joins forms of the same letter: a search for `محمد` finds `مُحَمَّد`. The same is true for menus. See [Search](search.md).

## Published pages

`<Content>` keeps the direction of each block. Set `lang` too, so browsers and screen readers know the language:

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

## Another language, or your own words

[Languages](languages.md) has 38 more languages, ready to import. A locale is an object of messages, so you can also start from English and translate:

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

Use `id` for the language tag and pass the object as `locale={german}`. Keep the original `id` to change a few words of a built-in language. With `satisfies LocaleDefinition`, TypeScript checks the field names and message keys as you write the object.

## What has been checked

Layout is checked in both directions with pictures and tests. The Arabic words have not been reviewed by a native editor yet.
