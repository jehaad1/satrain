# Import and export

Documents can come from Word, Excel, CSV, HTML and Markdown, and go back out to them.

<!-- demo: markdown -->

| Format | In | Out | With |
| --- | --- | --- | --- |
| JSON | yes | yes | `@satrain/core` |
| HTML | yes | yes | `@satrain/core` |
| Markdown | yes | yes | `@satrain/core` |
| Word (`.docx`) | yes | yes | `@satrain/export` |
| Excel (`.xlsx`) and CSV | yes | yes, tables | `@satrain/export` |
| PDF | no | through the browser's Print | |

JSON keeps everything. Word import and export, Excel import and Markdown export return a report of what they could not keep. CSV import uses `onLoss`. `getHTML`, `toHTML`, `tableToCsv` and `tableToXlsx` return only the output.

## Word

<!-- host:
import type { JSONObject, SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
declare const table: JSONObject;
declare const file: File;
declare const doc: JSONObject;
-->
```ts
import { fromDocx, toDocx } from "@satrain/export";

const { bytes, report } = toDocx(editor.getJSON(), {
  title: "Plan",
});

const imported = await fromDocx(
  new Uint8Array(await file.arrayBuffer()),
);
editor.setContent(imported.json);
```

`bytes` is the file. Put it in a `Blob` to offer it as a download.

By default, pictures up to 8 MB each stay in the document. The original files are in `imported.assets`, with the same `src` as the pictures. Use `images: "data-uri"` to skip the list of files. Check `imported.report.losses`: it names larger pictures, SVG files and drawings that did not come along.

For larger pictures, SVG or a site that stores pictures separately, pass the editor's uploader when importing.

```ts
import { fromDocx } from "@satrain/export";

const uploaded = await fromDocx(new Uint8Array(await file.arrayBuffer()), {
  images: editor.uploads.storeFile,
});
editor.setContent(uploaded.json);
```

You can pass your own `images` function instead. It receives each picture once as a `File` and returns its URL, directly or in a promise. The import waits for the addresses. If the function fails or returns no usable URL, the import rejects before you replace the document.

A database that the document keeps itself is written as a table. For one whose rows live in your store, hand them over by the id of the database. One without rows is left out, and the report says so:

```ts
import type { DatabaseContent } from "@satrain/core";
import { toDocx } from "@satrain/export";

declare const rows: DatabaseContent;

const plan = toDocx(editor.getJSON(), {
  databases: new Map([["tasks", rows]]),
});
```

## Tables

```ts
import { csvToTable, tableToCsv } from "@satrain/export";

const csv = tableToCsv(table, { bom: true });
const back = csvToTable("name,age\nAda,36", {
  onLoss: (losses) => console.log(losses),
});
```

`bom` lets Excel read Arabic and accents. `csvToTable` also takes the bytes of a file, and then reads files that Excel saved in an older Windows encoding. It reads 5,000 rows and 100 columns, and `onLoss` tells you what was beyond that.

`tableToXlsx` and `fromXlsx` do the same for Excel, with merged cells, links, widths, colors and the direction of the table. Percent, money and other numbers read as the sheet shows them. `007` and phone numbers stay text.

Cells that look like a formula are made safe on the way out, so a spreadsheet does not run them.

## HTML and Markdown

<!-- demo: import -->

`editor.getHTML()` and `editor.getMarkdown()` give you the open document. Without an editor, use the content engine:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const { json } = engine.load(doc);
const html = engine.toHTML(json);
const { output, report } = engine.toMarkdown(json);
```

Use `load` to check incoming documents before conversion. `toHTML` checks again, but `toMarkdown` assumes the input has already passed validation.

Plain Markdown loses colors, block ids and a few other things. `report.losses` lists them.

## Files that read back exactly

Sometimes you want HTML or Markdown that people can read and that also opens again with nothing lost. Both can carry the document inside:

```ts
import { createContentEngine } from "@satrain/core";

const engine = createContentEngine({ preset: "blocks" });
const markdown = engine.toMarkdown(doc, { sidecar: true }).output;
const page = engine.toHTMLLossless(doc);
const { json, exact } = engine.fromHTMLLossless(page);
```

`exact` is `false` when someone edited the file. Then it is read like any other HTML.

## Paste

Paste from Word, Google Docs, Notion, web pages and spreadsheets is cleaned first. Structure stays, and foreign styling goes. The `paste` option changes the rules:

```tsx
import { Editor } from "@satrain/react";

<Editor
  paste={{
    colors: "drop",
    remoteImages: "drop",
    lineBreaks: "paragraph",
  }}
/>;
```

- `colors` and `fonts` are `map`, `keep` or `drop`. `map` picks the nearest color of the editor.
- `remoteImages: "drop"` leaves out pictures that point at other sites.
- `markdown: "never"` keeps pasted Markdown as text.
