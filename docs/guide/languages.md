# Languages

The editor speaks English and Arabic from the start. `@satrain/locales` adds 38 more, and you can write your own.

```sh
npm install @satrain/locales
```

## One language

Each language is an import of its own, so your page loads only the ones it names:

```tsx
import { fr } from "@satrain/locales/fr";
import { Editor } from "@satrain/react";

export const Page = () => <Editor locale={fr} />;
```

The name of an import is the tag without its line: `ptBR` from `/pt-BR`, `zhCN` from `/zh-CN`.

## The language of the visitor

`loadLocale` fetches the language for a tag:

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

A region keeps its own numbers and dates: `fr-CA` is French with Canadian dates. `zh-HK` is Traditional Chinese, `no` is Norwegian Bokmål. A language that is not in the package gives English.

Another `locale` changes an open editor in place. The text, the selection and the undo history stay.

## A picker

`LOCALE_LIST` has the tag, the name and the direction of each language. The words are not loaded with it:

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

## Change some words

```ts
import type { LocaleDefinition } from "@satrain/core";
import { fr } from "@satrain/locales/fr";

export const ours: LocaleDefinition = {
  ...fr,
  messages: { ...fr.messages, "editor.placeholder": "Cher journal" },
};
```

Your code editor completes the names of the messages. One that is missing is shown in English.

## A language of your own

Give a locale an `id`, a direction and its messages. A complete one has every key of `LOCALES.en`:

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

Words with a count follow the plural rules of the language: `"{count, plural, one {# vorto} other {# vortoj}}"`.

## The languages

Arabic, Bangla, Bulgarian, Catalan, Chinese (Simplified and Traditional), Croatian, Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hebrew, Hindi, Hungarian, Indonesian, Italian, Japanese, Korean, Lithuanian, Malay, Norwegian, Persian, Polish, Portuguese (Brazil and Portugal), Romanian, Russian, Serbian, Slovak, Spanish, Swedish, Thai, Turkish, Ukrainian, Urdu and Vietnamese.

Arabic, Hebrew, Persian and Urdu turn the whole interface around. See [Arabic and right to left](arabic.md).

Every message is there in every language, and tests check the plurals and the names inside them. The words have not been read by a native speaker of each language yet. A better word is a welcome change.
