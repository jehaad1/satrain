# Satrain

[Website](https://satrain.jehaad.com) | [Docs](https://satrain.jehaad.com/docs/start/) | [Demos](https://satrain.jehaad.com/demos/)

Satrain is a rich text editor for React and ShadowJS, in English and Arabic. One engine and one document format serve a comment box, a page of blocks and a long document.

It is built on [TipTap](https://tiptap.dev) and [ProseMirror](https://prosemirror.net).

<a href="https://satrain.jehaad.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/pictures/editor-dark.png">
    <img alt="The first page of the website: a headline that is a running editor, and two lines that lead to a window with the whole editor in it: a comment, a line in Arabic and a board" src="brand/pictures/editor-light.png" width="1180">
  </picture>
</a>

<br>

```tsx
"use client";
import "@satrain/styles/satrain.css";
import { build, type JSONObject } from "@satrain/core";
import { Editor } from "@satrain/react";

export function Notes({ initial, save }: { initial?: JSONObject; save(json: JSONObject): void }) {
  return (
    <Editor
      preset="blocks"
      content={initial ?? build.doc(build.p(build.text("Hello")))}
      onChange={(change) => save(change.getJSON())}
    />
  );
}
```

The other presets are `inline`, `mini`, `chat`, `comment`, `article`, `document` and `none`. They share a JSON format. Each preset supports a different set of blocks and marks.

## Features

- **Writing**: headings, lists, tasks, quotes, code, callouts, toggles, columns, math, a table of contents, text color and size. A slash menu, a block handle with drag, a toolbar, a command palette and Markdown shortcuts.
- **Arabic and English**: each block finds its own direction. Menus, tables, search and keys work both ways. Both languages come with the package.
- **Tables**: drag to reorder, merge and split, sort, resize, paste from a spreadsheet.
- **Media**: keep small files in the document or connect an uploader. Enable `clickToLoad` to wait for a reader to press Play before loading an embed.
- **Search**: find and replace that knows Arabic letters and marks, with regular expressions.
- **Working together**: Yjs, or operational transform over Convex. Presence, comments and versions.
- **AI**: suggestions, a writing menu and an agent, through your own server. What an agent did is one undo step.
- **Databases**: table, board, list, gallery, calendar, timeline and chart, with relations and formulas.
- **Files**: import and export Markdown, HTML, DOCX, CSV and XLSX. See [which conversions report losses](docs/guide/import-export.md).
- **Recovery**: configure a local journal to restore unsaved edits after a crash.
- **Customization**: choose features, set CSS variables and replace toolbar buttons or menus.

## Packages

| Package | What it is |
| --- | --- |
| [`@satrain/core`](packages/core) | The engine. Also runs in Node and in workers. |
| [`@satrain/react`](packages/react) | `<Editor>`, static `<Content>`, hooks and the default UI |
| [`@satrain/styles`](packages/styles) | CSS: variables, themes, content and UI |
| [`@satrain/collab`](packages/collab) | Live editing with Yjs or Convex, presence |
| [`@satrain/ai`](packages/ai) | Suggestions, writing menu, agent, server proxy |
| [`@satrain/database`](packages/database) | The database block and its views |
| [`@satrain/locales`](packages/locales) | 38 more languages |
| [`@satrain/export`](packages/export) | DOCX, CSV and XLSX |
| [`@satrain/element`](packages/element) | `<satrain-editor>` for Vue, Svelte, Angular, Solid and plain HTML |
| [`@satrain/shadow`](packages/shadow) | ShadowJS and Dusk components, state selectors and a headless surface |
| [`@satrain/expo`](packages/expo) | Bridge for Expo DOM components. Experimental. |
| [`@satrain/testing`](packages/testing) | Fakes and contract tests for your adapters |

## Install

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

For ShadowJS or Dusk, see the [ShadowJS guide](docs/guide/shadow.md).

Use React and React DOM 18.3 or 19. [INSTALL.md](INSTALL.md) covers Next.js, Vite and the custom element for Vue, Svelte, Angular, Solid and plain HTML.

## Size

Run `npm run size` after building to compare first-load JavaScript across the React presets, the chat engine, the custom element and ShadowJS. The [performance guide](docs/guide/performance.md) shows how to load fewer features.

## Test coverage

The repository includes unit and property tests, browser tests in Chromium and WebKit, accessibility checks with axe and an install test for packed files. Mobile browser tests emulate phones.

These tests do not cover physical phones or tablets, live Convex or R2 accounts, or use by a screen reader user. The project has no independent security review yet.

## Documentation

- [The website](https://satrain.jehaad.com/docs/start/), in English and Arabic, with running demos
- [Getting started](docs/guide/start.md)
- [How it compares](https://satrain.jehaad.com/compare/) with BlockNote and TipTap
- [Recipes](docs/recipes/README.md): uploads, live editing, AI, databases, styling
- Reference: [props](docs/generated/reference/editor-props.md), [features](docs/generated/reference/features.md), [shortcuts](docs/generated/reference/shortcuts.md), [style variables](docs/generated/reference/tokens.md)
- [How it works inside](docs/internals/README.md)
- [Skill for coding agents](skills/satrain/SKILL.md)
- [Changelog](CHANGELOG.md)

## Run this repository

Node 22.18 or newer, and npm.

```sh
npm ci
npm run build
npm run dev     # the playground, at http://localhost:5173
npm run check   # lint, types and unit tests
```

[CONTRIBUTING.md](CONTRIBUTING.md) says the rest. Report a security problem in private: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE), by Jehaad Aljohani. Other people's code: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
