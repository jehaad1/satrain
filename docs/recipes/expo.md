# Expo

<!-- host:
import type { JSONObject } from "@satrain/core";
import type { DomEditorWebProps } from "@satrain/expo/dom";
import type { NativeKeyValueActions } from "@satrain/expo";
declare const page: { id: string; content: JSONObject };
declare const save: (value: { id: string; content: JSONObject }) => Promise<void>;
declare const presign: NonNullable<DomEditorWebProps["signUpload"]>;
declare const searchUsers: (query: { q: string }) => ReturnType<NonNullable<DomEditorWebProps["searchUsers"]>>;
declare const getToken: () => Promise<string>;
declare const locale: string;
declare const scheme: "light" | "dark";
declare const insets: { top: number; bottom: number; left: number; right: number };
declare const reduceMotion: boolean;
declare const props: DomEditorWebProps;
declare const endpoint: string;
declare const models: { default: string };
declare const native: { get: NativeKeyValueActions["get"]; set: NativeKeyValueActions["set"]; del: NativeKeyValueActions["delete"]; list: NativeKeyValueActions["list"] };
-->

The editor runs in a DOM component, which is a web view inside your app. The native side passes it JSON and async functions. This is experimental: it is tested with a simulated bridge in a browser, and has not been run on a real device.

Expo SDK 53 or newer is needed for DOM components.

## The DOM component

```tsx
// components/RichEditor.dom.tsx
"use dom";
import "@satrain/styles/satrain.css";
import { useRef } from "react";
import {
  DomEditor,
  type DomEditorWebProps,
} from "@satrain/expo/dom";
import {
  createDomHandle,
  type DomEditorHandle,
} from "@satrain/expo";
import {
  useDOMImperativeHandle,
  type DOMImperativeFactory,
} from "expo/dom";

export default function RichEditor({
  ref,
  ...props
}: DomEditorWebProps & { ref: React.Ref<DOMImperativeFactory> }) {
  const inner = useRef<DomEditorHandle>(null);
  // JSON goes in and nothing comes back: each one calls the editor.
  useDOMImperativeHandle(
    ref,
    () => ({
      focus: (where?: "start" | "end") =>
        inner.current?.focus(where),
      blur: () => inner.current?.blur(),
      setContent: (json) => inner.current?.setContent(json),
      insertBlock: (input) => inner.current?.insertBlock(input),
      runCommand: (name, args) =>
        inner.current?.runCommand(name, args),
      requestSnapshot: (id: string) =>
        inner.current?.requestSnapshot(id),
    }),
    [],
  );
  return <DomEditor ref={inner} {...props} />;
}
```

## The native screen

```tsx
import { useMemo, useRef } from "react";
import type { DOMImperativeFactory } from "expo/dom";
import RichEditor from "@/components/RichEditor.dom";
import {
  createSnapshotClient,
  type DomEditorHandle,
} from "@satrain/expo";

const ref = useRef<DOMImperativeFactory & DomEditorHandle>(null);
const reads = useMemo(
  () =>
    createSnapshotClient({
      send: (id) => ref.current?.requestSnapshot(id),
    }),
  [],
);

<RichEditor
  ref={ref}
  dom={{ style: { flex: 1 }, hideKeyboardAccessoryView: true }}
  preset="blocks"
  locale={locale}
  theme={scheme}
  content={page.content}
  documentKey={page.id}
  safeArea={insets} // keeps controls away from the notch
  reducedMotion={reduceMotion} // from AccessibilityInfo
  onChange={async (json, meta) => {
    await save({ id: page.id, content: json });
  }}
  // Signed on the native side. The web view sends the file.
  signUpload={async (meta) => await presign(meta)}
  searchUsers={async (q) => await searchUsers({ q })}
  getAuthToken={() => getToken()} // for AI calls made by the web view
  // focus, blur, ready, upload, notice and error
  onEvent={(e) => {
    reads.handle(e);
  }}
/>;

// Read the document: a question and its answer
const json = await reads.request();
```

## AI inside the web view

A stream cannot cross the bridge, so the web view calls your server itself. Only the short-lived token comes from the native side:

```tsx
// still in the .dom.tsx file
import { DomEditor } from "@satrain/expo/dom";
import { AIAssistant, openRouter } from "@satrain/ai";
const provider = openRouter({
  endpoint,
  models,
  getAuthToken: () => props.getAuthToken?.() ?? null,
});
<DomEditor
  {...props}
  local={{ children: <AIAssistant provider={provider} /> }}
/>
```

The key stays on your server. See [OpenRouter proxy](openrouter-proxy.md).

## Keep drafts outside the web view

The system can clear the storage of a web view. Keep drafts and the journal in native storage:

```ts
import { keyValueFromActions } from "@satrain/expo";

const store = keyValueFromActions({
  get: native.get,
  set: native.set,
  delete: native.del,
  list: native.list,
});
// pass it as `local={{ journal: { store } }}`
```

## Good to know

- In development, call `checkDomProps(props)`. It names what cannot cross the bridge, such as a `Date`, a `File` or a function that is not one of the known actions.
- Keep the component mounted and change `documentKey` to open another document. Starting the web view is the slow part.
- Let the editor fill the screen and scroll inside. `matchContents` asks the native side for each change of height.
- On a touch screen the toolbar sits above the keyboard and takes the place of the others.
- To debug, use the Safari Web Inspector for iOS and `chrome://inspect` for Android.

The folder `apps/examples/expo-dom` in the repository has this recipe as a small app. Its types are checked. It has not been run on a device either.
