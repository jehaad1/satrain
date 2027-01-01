# Installing

Use React and React DOM 18.3 or 19, or the [ShadowJS integration](docs/guide/shadow.md). For Vue, Svelte, Angular, Solid and plain HTML, the custom element includes React.

## Add it to your app

Use Node 20 or later for the editor packages, or Node 22.12 or later for ShadowJS. Your framework may require a newer version.

<!-- tabs -->

### Next.js

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

Put the editor in a file that starts with `"use client"`, and use it on any page:

```tsx
// app/note-editor.tsx
"use client";
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";

export const NoteEditor = () => <Editor preset="blocks" />;
```

[Next.js, Vite and other setups](docs/guide/frameworks.md) has the rest: the Pages Router, Tailwind and what the server sends.

### Vite and React

```sh
npm install @satrain/core @satrain/react @satrain/styles
```

```tsx
// src/main.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Editor preset="blocks" />);
```

There is nothing to add to `vite.config.ts`.

### ShadowJS and Dusk

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

Use matching versions of `@shadow-js/core` and `@shadow-js/web` from 1.3.0 through 1.x. See [ShadowJS and Dusk](docs/guide/shadow.md) for the Vite and server examples.

### Vue

```sh
npm install @satrain/element
```

```vue
<script setup>
import "@satrain/element";
import { ref } from "vue";

const note = ref("");
</script>

<template>
  <satrain-editor v-model="note" format="html" />
</template>
```

Tell Vue that the tag is an element and not one of your components:

```js
// vite.config.js
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

const isCustomElement = (tag) => tag === "satrain-editor";

export default defineConfig({
  plugins: [
    vue({ template: { compilerOptions: { isCustomElement } } }),
  ],
});
```

### Svelte

```sh
npm install @satrain/element
```

```svelte
<script>
  import "@satrain/element";

  let note = $state("");
</script>

<satrain-editor
  format="html"
  value={note}
  oninput={(event) => (note = event.currentTarget.value)}
></satrain-editor>
```

There is nothing to set up.

### HTML

A page without a build tool needs one folder beside it:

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

## Angular, Solid and Expo

Angular and Solid use the same element as Vue. The [package page](packages/element/README.md#in-a-framework) has the line for each of them, with every attribute and event. An Expo app shows the editor in a [DOM component](docs/recipes/expo.md).

Continue with [Getting started](docs/guide/start.md).

## Packages you can add

| Package | What it adds |
| --- | --- |
| `@satrain/collab` | Live editing with Yjs or your own server |
| `@satrain/ai` | The assistant and agents |
| `@satrain/database` | Databases in your own store. It comes with `@satrain/react` |
| `@satrain/locales` | 38 more [languages](docs/guide/languages.md) |
| `@satrain/export` | Word, Excel and CSV |
| `@satrain/expo` | Experimental bridge for Expo DOM components |
| `@satrain/testing` | Helpers for your tests |

## Update

All packages share one version. Update them together:

```sh
npm install @satrain/core@latest @satrain/react@latest @satrain/styles@latest
```

See the [changelog](https://satrain.jehaad.com/changelog/) before upgrading. Until 1.0, minor releases may include breaking changes.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| Two versions of `@satrain/core` in one app | Update all the packages in one command |
| The editor has no styles | Import `@satrain/styles/satrain.css` once. See [Troubleshooting](docs/guide/troubleshooting.md) |

## Work on Satrain itself

You need Node 22.18 or newer, and npm.

```sh
git clone https://github.com/jehaad1/satrain editor
cd editor
npm ci
npm run build
npm run dev
```

This opens the playground. `npm run pack:all` writes every package as a file into the folder `.packs`, and `npm run smoke:install` checks that they install into a clean app. [CONTRIBUTING.md](https://github.com/jehaad1/satrain/blob/main/CONTRIBUTING.md) has the rest.
