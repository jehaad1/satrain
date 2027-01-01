# Databases

`@satrain/database` shows rows from your database inside a document. The setup is in the [recipe](../recipes/database.md).

## 1. The block, and where its rows are

The node has an id of a database and an id of a view. With an adapter it is only that: the rows are with you, each change of a cell is no change of the document, and permissions for rows are possible.

Without an adapter the node also has `data`: the fields, the views and the rows of its database. So `/database` works at once, and the rows are saved, shared, copied and exported with the document. It is meant for up to some thousand rows, edited by one person at a time: of two changes at the same moment the later one stays. `storedDatabases(json)` hands the rows over when a page outgrows this. A block that has `data` always opens from it, also after you add an adapter.

The consequences: copying a block makes a second window on the same data. Filters that a person tries out are theirs until they save them to the view. What opens a row is a callback.

## 2. Data

Fields, rows, views and queries are JSON. The types are in `packages/database/src/model.ts`. Field types: text, number, select, multi-select, date, checkbox, URL, email, phone, person, files, rating, formula, relation, rollup, and the four kinds of created and updated.

A relation can have a reverse field in the other database.

## 3. The adapter

`DatabaseAdapter` has two reactive reads (`schema`, `rows`), the writes, and `can(action)`. Reads return a store: a snapshot and a subscription. `evaluateQuery` filters, sorts and groups rows for adapters that load everything. `memoryDatabaseAdapter` is for demos and tests. `documentDatabaseAdapter` keeps each database in its block; `<DatabaseBlocks>` uses it when you give no adapter.

`can()` only shapes the interface. Your backend must check.

A mutating method that rejects means the store refused. Between the store and the views sits `view/saves.ts`: a change is shown the moment it is made (cells, places, deletions, the view), stays when it was refused until the person tries again or discards it, and is dropped once the store shows it. A new row is the exception: its id comes from the adapter, so it appears when the store answers. Loading that failed is told with the optional `failed(databaseId)`: a store with the function that tries again, or `null`.

## 4. Views

Table, board, list, gallery, calendar (month, week, day), timeline and chart. Rows, cards and lanes are windowed, so only what is visible is drawn. Every drag has a way with the keyboard or a click. What is dragged is a copy under the pointer (`ui/drag/lift.ts`); its place opens among the others (`view/drag-place.ts`), which slide (`ui/drag/use-slide.ts`), and the drag ends at once, whatever the store takes. A row opens as a built-in page (`ui/row-page`) unless the host passes `onOpenRow`. A chart has a table with the same numbers. Events, bars and chart parts are colored by a select field (`config.colorField`, `view/tint.ts`). Dates are edited in one picker (`ui/date-picker.tsx`), which reads what is typed (`view/read-date.ts`). A panel over a panel counts as its menu (`ui/panel.tsx`).

Tables follow the ARIA grid pattern. Because rows are placed absolutely, they are not a `<table>`.

The name of the database and the tools are one line, the views are the next. Pressing the active view again opens its menu. What is filtered or sorted right now stands under them in words, and each condition can be taken away there.

## 5. Formulas

```
prop("Price") * prop("Qty") * (1 - prop("Discount"))
if(prop("Status") == "Done", "Closed", "Open")
```

A formula is parsed to a tree and evaluated by our own code. There is no `eval`. Steps and depth have limits. An error is a value that is shown in the cell. Fields are named, and renaming a field rewrites the formulas that use it. A cycle is found and shown.

Functions: `sum round abs min max floor ceil pow sqrt toNumber`, `concat length lower upper replace contains slice format join count`, `if and or not empty`, `now today dateAdd dateBetween formatDate year month day weekday`.

## 6. Inside a document

| Topic | Rule |
| --- | --- |
| Events | The document ignores keys and pointers inside the database |
| Selection | A click on the frame selects the block. `Esc` inside returns to it. A press inside a selected block lands on what is under it at once |
| Dragging | The node is not `draggable`. A native drag would cancel the pointer events of the cards |
| Undo | While the focus is in the database, undo is its own stack. Elsewhere it is the document's |
| Static pages | `<Content databases>` draws a snapshot. No script is needed |
| Loading | The code of the views is loaded with the first database. `<Editor>` of the full entry does it (`react/src/databases`) unless the page has its own `<DatabaseBlocks>` (`databases.taken`). What is picked before the code is here stands in the page as `databaseId: "new.<view>.<template>.<any>"` without `data`, and is filled later; letters typed meanwhile become its name. Without a network the block offers to try again and does so itself when the network is back. A module that a browser failed to fetch is not asked for again while the page is open, so after any other failure the block says to reload |
| AI | `databaseAiSource` gives the agent read access through the same adapter |

## 7. Edge cases

| Case | What happens |
| --- | --- |
| The database is gone or forbidden | The block says so. The document is not touched |
| A field changes its type | Values that cannot be converted are listed before the change |
| An option is deleted while cells use it | The cells show that it was removed |
| Two people edit one cell | The adapter decides. The last write wins in the memory adapter |
| Empty values | Sorted last in both directions |
| A date without a time | A calendar date, the same in every time zone |
| A date with a time | Shown in the zone of the reader. Moving it keeps the time of day when the clocks change |
| Many rows are pasted | Written in batches, with a report of what failed |

The full list is in [`edge-cases.md`](edge-cases.md) under `EC-DBE` and `EC-DBX`.
