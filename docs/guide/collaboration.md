# Working together

Several people can write in one document at the same time. They see each other's carets, and undo only takes back your own changes.

<!-- demo: collab -->

There are two ways to connect. Use Yjs if you have a Yjs server or want to work offline for long. Use steps if your own backend can keep an ordered list of changes.

## With Yjs

Install Yjs next to the package, and the package that connects to your server:

```sh
npm install @satrain/collab yjs y-protocols
```

Yjs 13.6 or later 13 versions work. Two copies of Yjs in one app do not work together, and `npm ls yjs` shows whether you have them.

<!-- host:
import type { ConvexSyncOptions, YProviderLike } from "@satrain/collab";
import type { JSONObject, KeyValueStore, OtTransport, UserRef } from "@satrain/core";
import type * as YDoc from "yjs";
declare const ydoc: YDoc.Doc;
declare const provider: YProviderLike;
declare const me: UserRef;
declare const createdHere: boolean;
declare const template: JSONObject;
declare const transport: OtTransport;
declare const api: ConvexSyncOptions["api"];
declare const store: KeyValueStore;
declare const docId: string;
-->
```tsx
import { yjsSync } from "@satrain/collab";
import { Editor, SyncStatusIndicator } from "@satrain/react";
import * as Y from "yjs";

const doc = new Y.Doc();
const sync = yjsSync({ doc, provider, user: me });

export const Page = () => (
  <Editor preset="blocks" sync={sync}>
    <SyncStatusIndicator />
  </Editor>
);
```

`provider` is the connection from your Yjs library, such as y-websocket or Hocuspocus. `user` has an `id`, a `name` and, if you like, a `color` for the caret.

One adapter serves one editor. Make a new one for each document.

### Start a new document

Do not pass `content` together with `sync`. If two people open an empty document, both would add the text. Let the person who made the document fill it:

```ts
import { yjsSync } from "@satrain/collab";

const sync = yjsSync({
  doc: ydoc,
  provider,
  user: me,
  seed: { creator: createdHere, content: () => template },
});
```

### Work offline

```ts
import { yjsStorePersistence, yjsSync } from "@satrain/collab";

const sync = yjsSync({
  doc: ydoc,
  provider,
  user: me,
  persistence: yjsStorePersistence(store, `doc:${docId}`),
});
```

`store` is a key-value store such as `indexedDbKeyValue({ name: "my-app" })`. Changes made offline are sent when the connection is back.

When two people were offline, both keep their work: one can sort or move blocks while the other writes in them. Only when both rewrite the same few letters of one word several times, or both break the same line and move it, can a letter go missing, come back or stand there twice. Version history shows what was there before.

## With your own server

`openOtSync` sends small steps. Your server puts them in order and passes them on:

```ts
import { createEditor, openOtSync } from "@satrain/core";

const sync = await openOtSync({ transport, user: me });
const editor = createEditor({
  preset: "blocks",
  sync,
  content: sync.initial,
});
```

Here `content: sync.initial` is right, because it came from the server.

For Convex there is a ready-made transport. You pass it your functions:

```ts
import { convexSync } from "@satrain/collab";

const sync = await convexSync({
  api,
  schema: { preset: "blocks" },
  user: me,
});
```

It is tested against a model of the backend. It has not been run against a live Convex deployment.

## Show the connection

`<SyncStatusIndicator>` shows whether the changes have reached the server. For your own display, `useSyncStatus` returns `idle`, `connecting`, `synced`, `syncing`, `offline` or `error`.

If the server refuses a person, the editor becomes read only and keeps the unsent text, so it can be copied.

## What to know

- Live editing keeps the changes itself. The `journal` option is off while `sync` is set.
- The server decides who may read and write, for each connection. See [Security](security.md).
- Everyone should have the same features turned on. An editor that meets a block or a style it does not know becomes read only and writes nothing, so nothing of the others is lost. To take a feature out of your app, first make sure that no shared document uses it.
- When two people change one line at the same moment, both keep their words, each once.
- A read-only page shows what the others write, as they write it.
- When somebody deletes a block while somebody else writes in it, the block comes back if at least twelve new letters were written in it. Fewer go with it. What somebody wrote in an empty line always comes back.
- When somebody moves, converts or joins a block while another person writes in it, the words go along, also when their writer has closed the page already.
- Bold, links and colors go along with the words when somebody else splits, joins or moves that line at that moment.
- Save a copy of the document as JSON from time to time, for search, exports and [versions](versions.md).

[Comments](comments.md) work with and without live editing.
