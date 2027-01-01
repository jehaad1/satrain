# @satrain/export

Word, Excel and CSV for Satrain (سطرين), in both directions. It runs in the browser and in Node 20 or newer, and depends only on `@satrain/core`.

<!-- host:
import type { SatrainEditor } from "@satrain/core";
import type { DocxOptions } from "@satrain/export";
declare const editor: SatrainEditor;
declare const assets: NonNullable<DocxOptions["assets"]>;
declare const file: File;
-->
```ts
import { toDocx, fromDocx, tableToCsv, tableToXlsx, csvToTable, fromXlsx } from "@satrain/export";

const { bytes, report } = toDocx(editor.getJSON(), { title: "Plan", locale: "ar-SA", assets });
const { json, assets: images, report: lost } = await fromDocx(new Uint8Array(await file.arrayBuffer()));
editor.setContent(json);
```

- Word import and export and Excel import return a report. CSV import takes `onLoss`. CSV and Excel export return only the output.
- Supported raster images up to 8 MB each stay in the document. Check the import report for skipped images, including SVG files. To upload before loading, pass `{ images: editor.uploads.storeFile }` to `fromDocx`.
- Files that unpack to something far too large are refused.
- Cells that look like a formula are made safe in CSV.

It is tested with files that the tests make and damage. It has not been checked with a large collection of real Word and Excel files.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The guide is [Import and export](../../docs/guide/import-export.md).

[Changelog](https://satrain.jehaad.com/changelog/)
