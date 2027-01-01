# @satrain/shadow

Use Satrain in a ShadowJS or Dusk app. Use Node 22.12 or later and matching versions of `@shadow-js/core` and `@shadow-js/web` from 1.3.0 through 1.x.

```sh
npm install @satrain/shadow @satrain/core @satrain/styles
```

```tsx
/** @jsxImportSource @shadow-js/web */
import "@satrain/styles/satrain.css";
import { Editor, useEditorState } from "@satrain/shadow";
import type { SatrainEditor } from "@satrain/core";
import { useSignal } from "@shadow-js/core";

export function Note() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const words = useEditorState(editor, (e) => e.stats().words);
  return (
    <main>
      <Editor editor={receive} preset="blocks" styles={false} />
      <output>{words() ?? 0}</output>
    </main>
  );
}
```

- `Editor` renders HTML on the server. Pass `locale="ar"` for Arabic. The full UI uses React inside, so its download includes React and React DOM when the component mounts. Load the stylesheet with the page and set `styles={false}` for matching spacing before hydration.
- For both `Editor` and `HeadlessEditor`, a signal passed to `content` is read once. Use `editor()?.setContent(next)` for a deliberate replacement. Appearance, locale and mode follow signals. Choose the preset and features at creation.
- `editor` receives the engine and then `null` on disposal. Use `onMount` to focus when the view is ready. A ShadowJS error boundary can handle loading and initialization errors.
- `useEditorState(editor, select, equals?)` returns a lazy accessor. It accepts an editor or a signal, returns `undefined` while waiting and compares results with `Object.is` by default.
- `Content` renders sanitized document HTML without React or an editing view. Pass stored JSON on the server and use `lang="ar" dir="rtl"` for Arabic. Importing HTML requires a DOM.
- `HeadlessEditor` and `useEditorState` from `@satrain/shadow/headless` give you a React-free editing surface for `inline`, `mini` (default), `comment` and `chat`. Supply your own controls. There are no menus, database views or chat delivery services.

See the [ShadowJS guide](https://github.com/jehaad1/satrain/blob/main/docs/guide/shadow.md) for Vite, Dusk and a custom toolbar.

[Changelog](https://satrain.jehaad.com/changelog/)
