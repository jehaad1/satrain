# @satrain/react

The editor of Satrain (سطرين) as React components: the text, the toolbars, the menus and the hooks. It works with React 18.3 and 19, in Next.js and in Vite.

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const json: JSONObject;
declare const save: (json: JSONObject) => void;
-->
```tsx
"use client";
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";

<Editor
  preset="blocks"                 // inline | mini | chat | comment | article | blocks | document | none
  locale="ar"                     // or "en"; each block finds its own direction
  theme="system"                  // light | dark | system
  content={json}
  onChange={(change) => save(change.getJSON())}
/>;
```

## Entries

| Import | For |
| --- | --- |
| `@satrain/react` | The full editor: every feature, English and Arabic, all services |
| `@satrain/react/profiles` | Small editors: `CommentEditor`, `ChatEditor`, `MiniEditor`, `InlineEditor`, `ArticleEditor`, `ChatComposer` |
| `@satrain/react/lean` | The same components with no features inside. You pass the `catalogue` |
| `@satrain/react/plain` | Full entry without the `"use client"` directive |
| `@satrain/react/ssr` | `Content` for server components |

The full editor accepts `locale="ar"`. For the profile editors, pass `locale={LOCALES.ar}` with `LOCALES` from `@satrain/core`.

## Components and hooks

- `<Editor>` is the whole editor. [All props](../../docs/generated/reference/editor-props.md) lists what it takes.
- `<Content>` shows a stored document without an editor. Use it in lists, feeds and published pages.
- `<LazyEditor>` shows the text and becomes an editor when someone clicks or types.
- `<CommentsPanel>` and `<VersionHistory>` go inside `<Editor>`.
- `EditorProvider`, `EditorContent` and `Toolbar` are the parts for a layout of your own.
- `useEditorState` reads something from the editor and renders again only when it changes.

[Installing](../../INSTALL.md) shows how to add the packages to your app. Start with [Getting started](../../docs/guide/start.md), then [Toolbar and menus](../../docs/guide/toolbar.md).

[Changelog](https://satrain.jehaad.com/changelog/)
