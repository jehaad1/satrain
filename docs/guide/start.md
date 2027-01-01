# Getting started

Satrain is a rich text editor for React, Next.js, ShadowJS, Vue, Svelte, Angular and plain HTML. One component does a comment box and a whole page, and both are stored as the same JSON.

## Add Satrain to your app

<!-- tabs -->

### React

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Editor } from "@satrain/react";

type Props = { save(doc: JSONObject): void };

export const Page = ({ save }: Props) => (
  <Editor
    preset="blocks"
    content="# Write me two lines"
    contentType="markdown"
    onChange={(change) => save(change.getJSON())}
  />
);
```

### Next.js

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
"use client";
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Editor } from "@satrain/react";

type Props = { save(doc: JSONObject): void };

export const Page = ({ save }: Props) => (
  <Editor
    preset="blocks"
    content="# Write me two lines"
    contentType="markdown"
    onChange={(change) => save(change.getJSON())}
  />
);
```

### ShadowJS

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/shadow";

export const Page = () => (
  <Editor preset="blocks" styles={false} />
);
```

[ShadowJS and Dusk](shadow.md) has the Vite and server setup.

### Vue

```sh
npm install @satrain/element
```

```vue
<script setup>
import "@satrain/element";
import { ref } from "vue";

const note = ref("# Write me two lines");
</script>

<template>
  <satrain-editor v-model="note" format="markdown" />
</template>
```

Vue needs one line in `vite.config.js` to know the tag. [Installing](../../INSTALL.md#vue) has it.

### Svelte

```sh
npm install @satrain/element
```

```svelte
<script>
  import "@satrain/element";

  let note = $state("# Write me two lines");
</script>

<satrain-editor
  format="markdown"
  value={note}
  oninput={(event) => (note = event.currentTarget.value)}
></satrain-editor>
```

### HTML

```sh
npm install @satrain/element
cp -r node_modules/@satrain/element/dist/standalone satrain
```

```html
<script type="module" src="./satrain/satrain.js"></script>

<form>
  <satrain-editor name="note" format="html"></satrain-editor>
</form>
```

The form sends the text like the text of any other field.

<!-- /tabs -->

You need React 18.3 or 19, and nothing for the other frameworks: their element brings its own. [Installing](../../INSTALL.md) has the versions, Angular and Solid.

This is what you get. Type `/` to insert a block, and select text to format it.

<!-- demo: blocks -->

## What to know first

- `content` is read once, when the editor is created. To open another document, change `documentKey`.
- `onChange` waits for a pause in typing. Ask it for JSON, HTML, Markdown or text. Nothing is converted until you ask.
- Import the stylesheet once in your app.

## Pick a preset

A preset is a set of features that fit one job.

| Preset | Good for | What it has |
| --- | --- | --- |
| `inline` | Titles, names | One line with marks and links |
| `mini` | Short notes | Marks and links |
| `chat` | Message boxes | Adds quotes, lists, code, mentions, emoji |
| `comment` | Comments | Adds task lists and highlight |
| `article` | Long writing | Adds headings, callouts, equations, images, embeds |
| `blocks` | Pages of blocks | Adds tables, toggles, columns, files, comments, page breaks |
| `document` | Printed pages | Font family, font size, tables and page breaks |
| `none` | Custom editors | Plain paragraphs to start with |

You can add or remove single features in any preset. [Databases](databases.md), for example, are on in `blocks` and off in the others. See [Features](features.md).

You can open a comment in `blocks` without conversion. When opening a page in a smaller preset, check `onLoadIssues` for unsupported content.

## Show a document without an editor

Lists, feeds and published pages should not mount editors. Use `<Content>`:

<!-- host:
import type { JSONObject } from "@satrain/core";
declare const doc: JSONObject;
-->
```tsx
import { Content } from "@satrain/react/ssr";

export const Published = () => <Content content={doc} />;
```

It works in React Server Components and sends no editor code to the browser. See [Server rendering](ssr.md).

## Use a small editor for small jobs

For a comment box, load only the features for comments:

```tsx
import { CommentEditor } from "@satrain/react/profiles";

export const Reply = () => (
  <CommentEditor placeholder="Write a reply" />
);
```

[Performance](performance.md) explains how to choose a profile and add features.

## Next

- [Saving and recovery](saving.md): your own database, retries and two open tabs
- [ShadowJS and Dusk](shadow.md)
- [Next.js, Vite and other setups](frameworks.md)
- [Content: load, read, change](content.md)
- [Styling](styling.md)
- [Toolbar and menus](toolbar.md)
