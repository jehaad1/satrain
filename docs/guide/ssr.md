# Server rendering

Your server can send a document as readable HTML, with or without an editor on the page. People and search engines see the text before any script runs.

<!-- demo: static -->

## Show a document

`Content` turns a stored document into HTML. It has no hooks, so it works in React Server Components:

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const doc: JSONObject;
declare const loadDoc: (id: string) => Promise<JSONObject>;
-->
```tsx
import "@satrain/styles/satrain.css";
import { Content } from "@satrain/react/ssr";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Content content={await loadDoc(id)} />;
}
```

Import it from `@satrain/react/ssr`. The main entry is a client module.

The document is checked again while it renders, the same way the editor checks it. `className`, `theme`, `dir`, `lang` and `numerals` work as they do on the editor.

## The live editor on a server-rendered page

`<Editor>` also sends its document as HTML. After the page loads, the live editor takes its place without a jump:

```tsx
"use client";
import { Editor } from "@satrain/react";

export const Page = () => <Editor preset="blocks" content={doc} />;
```

This works with Cache Components in Next.js too. The page made at build time holds the readable document, and the editor starts in the browser. If you build an editor from parts with `useCreateEditor`, put your component in a `<Suspense>` of your own.

Pass `ssr="none"` to send an empty surface instead, for example when the page is private and the text would make it slow to send.

## HTML without React

For a feed, an email or a search index, use the content engine:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const html = engine.toHTML(engine.load(doc).json);
const text = engine.toText(doc);
```

Create the engine once and keep it.

## Your own blocks

`Content` knows the built-in features. If your documents use a block of your own, give it an engine that knows the block too:

<!-- host:
import type { AnyFeature } from "@satrain/core";
declare const recipeCard: AnyFeature;
-->
```tsx
import { createContentEngine } from "@satrain/core";
import { Content } from "@satrain/react/ssr";

const engine = createContentEngine({
  preset: "blocks",
  extend: [recipeCard],
});

export const Published = () => (
  <Content content={doc} engine={engine} />
);
```

## Databases on a published page

A database that is kept in the document is drawn as a table, with nothing to do. When its rows are in your store, the block holds only a reference, so you render them and pass the HTML in:

<!-- host:
import type { DatabaseSchema, Row } from "@satrain/database";
declare const schema: DatabaseSchema;
declare const rows: readonly Row[];
declare const databaseId: string;
-->
```tsx
import { createContentEngine } from "@satrain/core";
import { renderDatabaseHtml } from "@satrain/database/static";
import { Content } from "@satrain/react/ssr";

const engine = createContentEngine({ preset: "blocks" });
const table = renderDatabaseHtml({ schema, rows });

export const Published = () => (
  <Content
    content={doc}
    engine={engine}
    databases={{ [databaseId]: table }}
  />
);
```

Keep `@satrain/database/static` on the server. It brings React's server renderer with it.
