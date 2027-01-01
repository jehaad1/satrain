# Performance

Render text without an editor until someone starts editing. For a small field, load only the features you need.

## Many texts on one page

Use `<Content>` for a list of messages so each row can display text without creating an editor:

<!-- host:
import type { JSONObject, KeyValueStore } from "@satrain/core";
declare const doc: JSONObject;
declare const rows: readonly { id: string; json: JSONObject }[];
declare const save: (id: string, json: JSONObject) => void;
declare const send: (json: JSONObject) => void;
declare const store: KeyValueStore;
declare const docId: string;
-->
```tsx
import { Content } from "@satrain/react/ssr";

export const Feed = () =>
  rows.map((row) => <Content key={row.id} content={row.json} />);
```

If people can edit each one, use `LazyEditor`. It looks the same as `<Content>` and becomes an editor when someone clicks or types:

```tsx
import { LazyEditor } from "@satrain/react";

export const Notes = () =>
  rows.map((row) => (
    <LazyEditor
      key={row.id}
      label="Note"
      content={row.json}
      onCommit={(json) => save(row.id, json)}
    />
  ));
```

`onCommit` runs once when the person leaves, and only if something changed. The key that opened the editor is typed into it.

## Ship less code

For a reply box, use `CommentEditor` from `@satrain/react/profiles`. It leaves out the code for tables, media and databases:

```tsx
import { CommentEditor } from "@satrain/react/profiles";

export const Reply = () => (
  <CommentEditor placeholder="Write a reply" />
);
```

There are `InlineEditor`, `MiniEditor`, `ChatEditor`, `CommentEditor`, `ArticleEditor` and `ChatComposer`. The documents are the same, so a comment opens in the full editor later.

If a page has a full editor and a comment box, use the full import for both. A second one would only add code.

### What the small editors leave out

These editors start in English. Pass a locale and the services you need:

```tsx
import {
  journalService,
  LOCALES,
  searchService,
} from "@satrain/core";
import { ArticleEditor } from "@satrain/react/profiles";

const services = { search: searchService, journal: journalService };

export const Page = () => (
  <ArticleEditor
    locale={LOCALES.ar}
    services={services}
    journal={{ store, docId }}
  />
);
```

| Service | What it does |
| --- | --- |
| `searchService` | Find and replace |
| `journalService` | Recovery after a crash |
| `agentService` | `editor.agent` |
| `sortService` | `blocks.sort` |

### Your own mix

If you use `@satrain/core/lean` and show your own menus, panels or dialogs, add their messages before rendering them. The full `createEditor` from `@satrain/core` adds them automatically. The React UI loads its messages as needed.

```ts
import { createEditor, FIRST_LOCALES, MORE_MESSAGES } from "@satrain/core/lean";
import { comment } from "@satrain/core/profiles";

const editor = createEditor({ ...comment, locale: FIRST_LOCALES.ar });
editor.t.extend(MORE_MESSAGES);
```

`@satrain/react/lean` has the same editor with no features inside. You pass the ones you want:

```tsx
import { builtinFeatureList } from "@satrain/core";
import { comment } from "@satrain/core/profiles";
import { Editor } from "@satrain/react/lean";

const table = builtinFeatureList.filter(
  (feature) => feature.id === "table",
);
const catalogue = [...comment.catalogue, ...table];

export const Page = () => (
  <Editor
    {...comment}
    catalogue={catalogue}
    features={{ table: true }}
  />
);
```

`builtinFeatureList` brings every feature into the bundle, so this example shows the shape and saves nothing. For a real saving, take features from the ready-made profiles in `@satrain/core/profiles` or write your own.

## Keep renders cheap

- Read the document in `onChange`, not on every key. `getJSON`, `getHTML` and `getMarkdown` walk the whole document.
- Keep `features`, `ui`, `toolbar` and `extend` outside the component, or memoize them.
- To show something from the editor, use a selector. The component renders again only when the answer changes:

```tsx
import { useEditor, useEditorState } from "@satrain/react";

export function Words() {
  const words = useEditorState(
    useEditor(),
    (editor) => editor.stats().words,
  );
  return <span>{words}</span>;
}
```

- Do not store the document in React state on each change. The editor already has it.

## Long documents

As the number of blocks grows, the browser can spend more time on layout. Test typing and scrolling with a typical document on the devices your readers use.

For very long texts:

- Split the document into chapters or pages, and open one at a time.
- Turn off what you do not need, such as the status bar.
- Set limits, so that one paste cannot fill the page:

```tsx
import { Editor } from "@satrain/react";

<Editor limits={{ maxBlocks: 10_000, maxCharacters: 500_000 }} />;
```

## Measure your own

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
const { readyMs, blocks, lastTransactionMs } =
  editor.diagnostics.metrics();
```

The editor also writes marks that start with `satrain:` to the browser's timeline. See [Observability](../recipes/observability.md).
