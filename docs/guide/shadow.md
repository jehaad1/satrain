# ShadowJS and Dusk

Use `Editor` for the full interface, `Content` to read a document and `HeadlessEditor` for a small field with your own controls. The full UI uses React inside, so its download includes React and React DOM when the editor mounts.

In an existing ShadowJS app with Node 22.12 or later, keep `@shadow-js/core`, `@shadow-js/web` and the Vite plugin on the same version, starting at 1.3.0.

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

## Vite

Use `shadow()` from `@shadow-js/vite` in the Vite plugins. Set `jsx` to `preserve` and `jsxImportSource` to `@shadow-js/web` in tsconfig.json. Put an empty `<div id="app"></div>` in the page.

```tsx
/** @jsxImportSource @shadow-js/web */
// src/main.tsx
import { useSignal } from "@shadow-js/core";
import { render } from "@shadow-js/web";
import type { SatrainEditor } from "@satrain/core";
import { Editor, useEditorState } from "@satrain/shadow";

function Note() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [locked, lock] = useSignal(false);
  const words = useEditorState(editor, (e) => e.stats().words);
  return (
    <main>
      <button type="button" onClick={() => lock(!locked())}>
        {locked() ? "Edit" : "Read only"}
      </button>
      <Editor editor={receive} mode={locked() ? "readOnly" : "edit"}
        content="My first note" contentType="text" />
      <output>Words {words() ?? 0}</output>
    </main>
  );
}

const host = document.getElementById("app");
if (host) render(() => <Note />, host);
```

The editor brings its own styles. Appearance options such as `theme` and `toolbar`, plus `mode` and `locale`, accept signals or JSX expressions. Changing them keeps the selection and undo history. Choose the preset and features when you create the editor.

Both `Editor` and `HeadlessEditor` read `content` once, even if you pass a signal. Changing the signal later leaves the text alone. To replace the document, call `editor()?.setContent(next)`.

The `editor` callback receives the engine and then `null` on cleanup. Use `onMount` to focus the surface and `onChange` to [save the document](saving.md). Wrap the component in a ShadowJS `ErrorBoundary` to handle a failed download or initialization.

`useEditorState` takes an editor or its signal. Read the result as a function. Until the editor arrives it returns `undefined`. An unread selector does no work while you type. Select a single value such as `e.activeState().canUndo`. The default comparison is `Object.is`. Pass a third argument to compare arrays or objects yourself.

## Dusk

For Arabic, pass `locale="ar"` to `Editor` on the server and in the browser. This sets the language and default direction in the HTML before the editor loads. Import the stylesheet with the page so the preview uses the same spacing as the live editor. Set `styles={false}` to avoid loading it twice.

```tsx
/** @jsxImportSource @shadow-js/web */
// src/routes/note.tsx
import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/shadow";

export default function Note() {
  return <Editor preset="document" locale="ar" styles={false}
    content="مسودة اليوم" contentType="text" />;
}
```

Dusk hydrates the page. The preview stays until the editing surface is ready. Pass the same document, locale and options on both sides. Stored JSON works without a DOM. To import HTML, convert it to JSON where a DOM is available first.

## Read a document

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import type { JSONObject } from "@satrain/core";
import { Content } from "@satrain/shadow";

export function Preview(props: { doc: JSONObject }) {
  return <Content lang="ar" dir="rtl" content={props.doc} scale="page" />;
}
```

`Content` uses the engine to sanitize and render the document on the server and in the browser. It creates no editor and loads no React. You can pass a custom content engine with `engine`.

## Your own toolbar

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import { useSignal } from "@shadow-js/core";
import type { SatrainEditor } from "@satrain/core";
import { HeadlessEditor, useEditorState } from "@satrain/shadow/headless";

export function Reply() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const undo = useEditorState(editor, (e) => e.activeState().canUndo);
  return (
    <section>
      <button type="button" disabled={!undo()} onClick={() => editor()?.commands.undo()}>
        Undo
      </button>
      <HeadlessEditor preset="comment" editor={receive} />
    </section>
  );
}
```

The headless entry mounts the core view in the browser without React. Choose `inline`, `mini` (default), `comment` or `chat`. There are no toolbars, menus, database views or delivery service for chat. Use `Content` for the messages above the field.
