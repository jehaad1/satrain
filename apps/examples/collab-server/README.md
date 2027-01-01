# A server for writing together

One Node file. It keeps each document in a file of the `rooms` folder and tells the editor "saved" once the change is on disk.

```sh
npm start -w @satrain/example-collab-server
```

In the app:

```tsx
import { useRoom } from "@satrain/collab";
import { Editor } from "@satrain/react";

export function Notes() {
  const sync = useRoom({ room: "notes", url: "ws://localhost:1234", user: { id: "u1", name: "Sara" } });
  return <Editor sync={sync} />;
}
```

Without `url` the same line shares the document between the tabs of one browser, and needs no server.

## Before you publish it

**As it is, anyone who can reach this server can open, read and change any room, just by knowing or guessing its name.** That is why it listens on this computer only, until you start it with `HOST=0.0.0.0`.

`server.ts` has one place to close it: `accessOf(token, room)`. Check there who the person is and answer `"write"`, `"read"` or `"none"`. The app sends the token in the address, and a fresh one each time it connects:

```tsx
const sync = useRoom({
  room: "notes",
  url: async () => `wss://example.com?token=${await getToken()}`,
});
```

A person with `"none"` sees the document locked and keeps what they wrote. `"read"` lets them watch.

`createRoomServer` knows nothing of Node, so it also runs in Bun, Deno and Cloudflare: give it the sockets of that platform.
