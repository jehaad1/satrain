# Comments

People can select text, start a thread and answer each other. The document keeps only a mark with the id of the thread. The text of the comments lives in your store.

<!-- demo: comments -->

## Add comments

```tsx
import { createMemoryCommentStore } from "@satrain/core";
import { CommentsPanel, Editor } from "@satrain/react";

const me = { id: "ada", name: "Ada" };
const comments = createMemoryCommentStore({ user: me });

export const Page = () => (
  <Editor preset="blocks" user={me} comments={comments}>
    <CommentsPanel
      users={(id) => (id === me.id ? me : undefined)}
    />
  </Editor>
);
```

Select text and press `Mod+Alt+M`, or use the button in the toolbar. The memory store is for trying it out and is empty after a reload.

`users` turns the id of an author into a name and a picture. If you omit it, the panel uses the author saved with the comment. It shows the id only when the store has no author details.

The panel has three lists: open threads, resolved ones, and those whose text was deleted. A deleted text does not delete the conversation.

The panel is optional. When it is not on the page, a press on commented text opens the thread beside the words. `Mod+Alt+M` with the caret in commented text opens it too. A button above the text shows how many threads are open and opens the list of all of them. Place it elsewhere with `<CommentsButton />`.

The menu of a block has "Comment" too. A line is commented on its words. A picture or a table is commented as a whole and gets a small sign at its corner. Selected cells of a table make one thread, from their toolbar.

`@` in a comment offers the people of the editor's `mentions` option. Without that option it offers everybody who is in the document now and everybody who commented.

## In a room

A room from `useRoom` brings its own store. Comments are then on without any option, reach everybody like the text does, work offline and are there after a reload:

```tsx
import { useRoom } from "@satrain/collab";
import { Editor } from "@satrain/react";

export function Shared({
  me,
}: {
  me: { id: string; name: string };
}) {
  const sync = useRoom({ room: "launch-plan", user: me });
  return <Editor sync={sync} user={me} />;
}
```

Everybody in the room may write, answer and resolve, and only authors edit and delete what they wrote. This decides what the screen offers. If your server must forbid something, it has to check the changes itself.

Pass `comments` to the editor to use your own store instead, or `comments: false` to the room for none. `yjsCommentStore({ doc, user })` is the same store for a Yjs document of your own.

## Your own store

A store keeps the threads and tells the editor when they change:

<!-- host:
import type { Comment } from "@satrain/core";
import type { Thread } from "@satrain/core";
declare const http: { post<T>(path: string, body?: unknown): Promise<T>; patch<T>(path: string, body?: unknown): Promise<T>; del(path: string): Promise<void> };
declare const onThreads: (docId: string, listener: (threads: readonly Thread[]) => void) => void;
declare const role: "reader" | "writer";
-->
```ts
import {
  type CommentStore,
  createStore,
  type Thread,
} from "@satrain/core";

export function commentsOf(docId: string): CommentStore {
  const threads = createStore<readonly Thread[]>([]);
  const path = `/api/docs/${docId}/threads`;
  onThreads(docId, (next) => threads.set(next));
  return {
    threads,
    create: (input) => http.post<Thread>(path, input),
    reply: (threadId, body) =>
      http.post<Comment>(`${path}/${threadId}`, { body }),
    edit: (threadId, id, body) =>
      http.patch(`${path}/${threadId}/${id}`, { body }),
    delete: (threadId, id) =>
      http.del(
        id ? `${path}/${threadId}/${id}` : `${path}/${threadId}`,
      ),
    resolve: (threadId, resolved) =>
      http.patch(`${path}/${threadId}`, { resolved }),
    can: (action) =>
      role === "writer" ||
      action === "create" ||
      action === "reply",
  };
}
```

`onThreads` stands for whatever your backend uses to send changes: a socket, a live query or a timer.

- Call `threads.set` with a new list after every change, also after your own.
- The mark is added when `create` has finished. If it fails, nothing is left in the text.
- The body of a comment is a small document. Show it with `<Content preset="comment">`.
- `can` hides buttons. Your server must check the same rights again.

## Comment without editing

```tsx
import { createMemoryCommentStore } from "@satrain/core";
import { Editor } from "@satrain/react";

const me = { id: "ada", name: "Ada" };
const comments = createMemoryCommentStore({ user: me });

<Editor preset="blocks" mode="commentOnly" user={me} comments={comments} />;
```

People can read, select and comment, and cannot change the text. The mark of a new thread is still a change to the document, so your server must accept that change from a person who may only comment, and nothing else.

## From code

<!-- host:
import type { SatrainEditor } from "@satrain/core";
declare const editor: SatrainEditor;
-->
```ts
editor.on("commentClick", (event) => console.log(event));
console.log(editor.comments.orphans());
```

`editor.comments` can also create a thread on the selection, find where a thread is and take its mark away. `editor.comments.open(threadId)` shows a thread, for example from a link in a message, and `request({ blockId })` asks for a comment on a block.

## Copying and exporting

Threads do not travel with copied text, and exports leave the marks out. Adding or resolving a comment is not part of undo.
