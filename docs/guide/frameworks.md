# Next.js, Vite and other setups

<!-- host:
declare const html: string;
-->
In React, use a client component and a stylesheet. For ShadowJS or Dusk, follow the [ShadowJS guide](shadow.md).

## Next.js, App Router

Import the stylesheet in the root layout:

```tsx
// app/layout.tsx
import "@satrain/styles/satrain.css";
import type { ReactNode } from "react";

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

Put the editor in a file that starts with `"use client"`. The page around it can stay a server component:

```tsx
// app/note-editor.tsx
"use client";
import { Editor } from "@satrain/react";

export const NoteEditor = () => <Editor preset="blocks" />;
```

The server sends the document as readable HTML, and the live editor takes its place after the page loads. [Server rendering](ssr.md) has the details.

## Next.js, Pages Router

Import the stylesheet in `pages/_app.tsx`. Then use the editor in any page. No `"use client"` is needed:

```tsx
// pages/index.tsx
import { Editor } from "@satrain/react";

export default function Home() {
  return <Editor preset="blocks" />;
}
```

## Vite

```tsx
// src/main.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Editor preset="blocks" />);
```

There is nothing to add to `vite.config.ts`.

## ShadowJS and Dusk

The [ShadowJS guide](shadow.md) shows how to bind signals, render a document on the server and provide your own toolbar.

## Tailwind

With Tailwind 4, name the layers in this order before the imports, so that your utilities win:

```css
@layer theme, base, satrain, components, utilities;
@import "tailwindcss";
@import "@satrain/styles/satrain.css";
```

With Tailwind 3, or any reset that is not in a layer, import `@satrain/styles/satrain.flat.css` after the reset instead. [Living with host CSS](../recipes/host-css.md) explains why.

## Expo

The editor runs in a DOM component. [Expo](../recipes/expo.md) has the whole setup. It is experimental and has not been run on real devices.

## Without React

`@satrain/element` is the whole editor as an element for your HTML, with its menus, toolbars and styles. [Installing](../../INSTALL.md) has the lines for Vue, Svelte and a plain page.

```html
<script type="module">
  import "@satrain/element";
</script>

<satrain-editor name="body" placeholder="Write something"></satrain-editor>
```

What you write between the tags is the first document, and the browser reads it before the editor does. So put only your own HTML there. HTML from other people goes into `value`, where the editor cleans it before it reaches the page:

```ts
import "@satrain/element";

const editor = document.querySelector("satrain-editor");
if (editor) {
  editor.format = "html";
  editor.value = html;
}
```

## Only the engine

`@satrain/core` runs in the browser, in Node and in workers. It needs no DOM until you mount it, and it has no menus and no toolbars:

```ts
import { createEditor } from "@satrain/core";

const element = document.getElementById("editor");
const editor = createEditor({ preset: "blocks" });
if (element) editor.mount(element);
```

Call `editor.destroy()` when you are done.

## A strict content security policy

The editor never uses `eval` or inline scripts. In the browser it also writes no inline style attributes. Saved and server-rendered HTML does, for example for column widths. See [Strict CSP](../recipes/csp.md).
