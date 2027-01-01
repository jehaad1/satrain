# @satrain/locales

Forty languages for the Satrain (سطرين) editor: every word of the toolbar, the menus, the comments, the AI and the databases. Each language is a file of its own, so a page downloads only the ones it names.

```sh
npm install @satrain/locales
```

One language, known in advance:

```tsx
import { Editor } from "@satrain/react";
import { fr } from "@satrain/locales/fr";

<Editor locale={fr} />;
```

The language of the visitor, fetched when it is needed:

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
import { loadLocale } from "@satrain/locales";

editor.setLocale(await loadLocale(navigator.language));
```

- **A picker**: `LOCALE_LIST` has the tag, the name in its own words, the English name and the direction of each.
- **Your own words**: `{ ...fr, messages: { ...fr.messages, "mark.bold": "Très gras" } }`.
- **Right to left**: Arabic, Hebrew, Persian and Urdu turn the whole editor around.

The languages are complete and marked `beta`: they were not yet read by a native speaker of each. A better word is a welcome change.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The guide is [Languages](../../docs/guide/languages.md).

[Changelog](https://satrain.jehaad.com/changelog/)
