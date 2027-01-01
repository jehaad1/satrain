# @satrain/collab

Live editing for Satrain (سطرين). Connect with Yjs, or with a server that stores an ordered list of editing steps.

```sh
npm install @satrain/core @satrain/react @satrain/collab yjs y-protocols
```

## Yjs

<!-- host:
import type { JSONObject } from "@satrain/core";
import type { ConvexSyncOptions } from "@satrain/collab";
declare const initialJson: JSONObject;
declare const api: ConvexSyncOptions["api"];
declare const user: { id: string; name: string };
declare const report: (error: unknown) => void;
-->
```ts
import { createEditor } from "@satrain/core";
import { yjsSync } from "@satrain/collab";
import * as Y from "yjs";

const doc = new Y.Doc();
const sync = yjsSync({
  doc,
  user: { id: "ada", name: "Ada" },
  seed: { creator: true, content: () => initialJson },   // only for the person who made the document
});
const editor = createEditor({ preset: "blocks", sync });  // undo takes back your own changes only
```

Pass `provider` to connect to a server. `yjsStorePersistence` keeps the document on the device for work without a connection.

## Convex

```ts
import { createEditor } from "@satrain/core";
import { convexSync } from "@satrain/collab";

const sync = await convexSync({
  api,                                   // your Convex functions
  schema: { preset: "blocks" },
  user,
  onSyncError: (e) => report(e),         // for example when access is denied
});
const editor = createEditor({ preset: "blocks", sync, content: sync.initial });
```

It tries again after a failure, catches up when the page wakes, and becomes read only with the unsent text kept when access is denied. It is tested against a model of the backend and has not been run against a live deployment.

## Carets and names

`yjsPresence` is part of `yjsSync`. `transportPresence` does the same over any channel you have.

[Installing](../../INSTALL.md) shows how to add the packages to your app. The guide is [Working together](../../docs/guide/collaboration.md).

[Changelog](https://satrain.jehaad.com/changelog/)
