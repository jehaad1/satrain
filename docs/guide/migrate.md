# Moving to Satrain

Bring the documents you already have. Satrain reads BlockNote blocks, TipTap JSON, HTML and Markdown, and it tells you what it could not keep.

Convert a copy first. Read the issues before you save anything over the original.

## From BlockNote

`importBlockNote` turns stored BlockNote blocks into a Satrain document. You pass it in, because most apps do not need it in their bundle:

<!-- host: declare const blocks: readonly unknown[]; -->
```tsx
import { importBlockNote } from "@satrain/core";
import { Editor } from "@satrain/react";

<Editor
  content={blocks}
  contentType="blocknote"
  importers={{ blocknote: importBlockNote }}
  onLoadIssues={(issues) => console.table(issues)}
/>;
```

## From TipTap or ProseMirror

The format is TipTap JSON, so most documents open as they are. Pass the JSON as `content`.

A node that Satrain does not know is reported in `onLoadIssues`. If it is one of your own, write a feature that adds a node with the same name. See [Your own block](custom-block.md).

## From HTML or Markdown

```tsx
import { Editor } from "@satrain/react";

<Editor content="# Notes" contentType="markdown" />;
```

`contentType` is `html`, `markdown`, `text` or `json`. The default is `json`.

## Convert everything at once

For a whole table of documents, use the content engine in a script:

<!-- host:
declare const rows: readonly { id: string; html: string }[];
declare const store: (id: string, json: object) => Promise<void>;
declare const window: { document: Document };
-->
```ts
import { createContentEngine } from "@satrain/core";

// In Node: const { window } = new JSDOM(""); from the package jsdom
const engine = createContentEngine({
  preset: "blocks",
  document: window.document,
});
for (const row of rows) {
  const { json, issues } = engine.load(row.html, "html");
  if (issues.length > 0) console.warn(row.id, issues);
  await store(row.id, json);
}
```

Only HTML needs a `document`. JSON, Markdown and text load in plain Node.

## Document versions

The first schema version is 1. Use `migrations` for your own formats. A missing or failed migration leaves the original document read-only. Documents from a newer schema open read-only by default. See `allowNewer`.
