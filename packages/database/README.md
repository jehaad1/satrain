# @satrain/database

Database blocks for Satrain (سطرين): typed rows inside a document, shown as a table, board, list, gallery, calendar, timeline or chart. The rows are saved in the document, or stay in your store. `<Editor>` from `@satrain/react` brings this package and keeps the rows in the document. Use it directly when the rows are in your own store:

```tsx
import { Editor } from "@satrain/react";
import { DatabaseBlocks, memoryDatabaseAdapter } from "@satrain/database";

const adapter = memoryDatabaseAdapter();      // for trying it out; write your own for your data

<Editor preset="blocks">
  <DatabaseBlocks adapter={adapter} />
</Editor>;
```

- Fields can be text, number, choice, date, checkbox, link, email, phone, person, file, rating, relation, rollup or formula.
- Views have filters, sorting, groups and search. Rows and cards can be dragged, and changes can be undone.
- CSV import accepts up to 100,000 rows and 200 columns. CSV export escapes text that a spreadsheet could read as a formula.
- `@satrain/database/static` makes HTML for published pages.
- `databaseAiSource` lets the assistant read databases that you name.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The guide is [Databases](../../docs/guide/databases.md).

[Changelog](https://satrain.jehaad.com/changelog/)
