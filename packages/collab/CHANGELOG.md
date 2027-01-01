# @satrain/collab

## 0.1.0

The first version on npm.

- `useRoom({ room })` shares a document between browser tabs. Add `url` to connect to a room server.
- Connect an existing Yjs document with `yjsSync`, or use `convexSync` with a backend that stores editing steps.
- Words that somebody writes in a block while another person moves, converts or joins it go along, also when their writer has already closed the page.
- Comments are shared with the room (`yjsCommentStore`).
- The save status reports storage failures and changes the server refused.
