# Profiles, size and dependencies

One engine has to serve a comment box and a long document. A profile is a preset with a promise about its size.

## 1. The idea

Profiles share a JSON format. Each profile has its own schema. A comment opens in the full block editor without conversion. A smaller profile may remove content it cannot represent.

## 2. Presets

| Preset | For |
| --- | --- |
| `inline` | One line: a title, a label, a cell |
| `mini` | Marks and links in short text |
| `chat` | A message composer |
| `comment` | Comments: chat with task lists and highlights |
| `article` | Long text with media |
| `blocks` | A page of blocks with everything |
| `document` | A document with a toolbar, fonts and page breaks |
| `none` | The bare schema, to build your own |

The exact features of each preset are in [features](../generated/reference/features.md).

## 3. The chat composer

`createChatComposer` is the behavior without a view, and `<ChatComposer>` is the view.

- **Send.** Enter sends, or Mod-Enter with `submitOn`. It never sends while an input method is composing. The composer is cleared only after `onSubmit` resolves, so a failed message stays.
- **Attachments.** Files go to a tray beside the text and not into the document. Each has its progress, its error and a retry.
- **Drafts.** Kept per conversation in a store that you pass, and removed after sending.
- **Limits.** Characters, words, mentions and attachments. A message over a limit cannot be sent.
- **Quote and edit.** `quote()` inserts a quote with its author. `mode="edit"` edits a sent message in place.
- **Typing.** `onTypingChange` is throttled and has no content.
- **Messages.** Show them with `<Content>`, never with an editor.

## 4. Many editors on one page

1. Use `<Content>` to show text without creating an editor.
2. `<LazyEditor>` shows the content and becomes an editor on a click, on focus or on the first key. The first key is not lost, and the caret goes to the place of the click.
3. Use `inline` or `mini` in rows and cells.
4. Shared caches hold only values that never change.

## 5. The size gate

`npm run size` bundles small apps against the built packages and adds up the compressed first download. `scripts/size-probe/budget.json` has one ceiling for each, and the ceilings go down, not up.

The one exception so far, on December 31, 2026: `blocks` went from 336 to 344 KB, `comment` from 263 to 265, `core-chat` from 173 to 176 and `element` from 361 to 371. What came in with it is needed by the first keystroke or the first call: one set of rules for where a block may land (`placement/land.ts`, for Backspace, Enter, paste and drag), reading and writing a range for AI without losing its formatting (`agent/range.ts`, `keep.ts`, `carry.ts`), the commands of columns, and the drawings of the first icons. The movement of blocks (`geometry/flow.ts`) was taken out of the first download at the same time.

The probes cover `blocks`, `comment`, `chat`, `mini`, the headless chat engine, the standalone element and ShadowJS. Check the report for the actual gzip sizes.

The ShadowJS probe has a first-load budget of 30 KB gzip including the ShadowJS runtime. The probe rejects any editor engine, React or mount code in the initial chunks. The budget is a limit, not a measured size.

How a small profile stays small:

- The full entry points carry every feature. `/lean` carries none and takes a `catalogue`. `/profiles` has the ready pairs.
- The order is the `catalogue` option, then the React context, then an error with a hint. An editor is never empty without a reason.
- The engine never imports a feature. Shared parts go through the registry or a small helper module.
- What nobody needs before the first action is a chunk of its own, fetched when the browser is idle: the paste pipeline (`paste/load.ts`), the library that places menus (`geometry/floating.ts`), and the words of menus, panels and dialogs (`MORE_MESSAGES`). An action that comes before its chunk waits for it and is never lost.
- `en-first.ts` and `ar-first.ts` hold only the words of the first paint and the engine. New words go to `en.ts` and `ar.ts`, and the `first-messages` check says when one is needed earlier. A lazy part is wrapped with `lazyPart`, which waits for the words too. A part that is exported as it is asks for them with `withAllMessages`.
- Every top-level `defineFeature(...)` is marked `/* @__PURE__ */`, and lists of features are built without spreads. Otherwise bundlers keep all of them.
- Services such as the journal, search and the agent are passed in by the full entry points.
- Measure the built `dist`, not the source.

## 6. Dependencies

A runtime dependency must be worth its size, and its license must allow it. GPL, AGPL and MPL are refused. `check-deps-budget` counts the packages: at most 25 for `core` and 30 for `react`. `check-licenses` reads the licenses from the lockfile.

| Package | Used by | Why |
| --- | --- | --- |
| `@tiptap/core`, `@tiptap/pm` | core | The engine. Only `kernel/` imports it |
| `@tiptap/markdown` | core | Reads and writes Markdown |
| `prosemirror-collab` | core | The client of the operational transform sync |
| `re2js` | core | Regular expressions that take linear time. Loaded when a search uses one |
| `@floating-ui/dom` | react | Places menus |
| `@satrain/database` | react | The views of the built-in databases. The full entry fetches them with the first database (`databases/load.ts`), nothing of them is in the first load. `react` is their peer, so there is one copy of it |
| `yjs`, `y-prosemirror`, `y-protocols` | collab | Sync with Yjs |
| `@shadow-js/core`, `@shadow-js/web` (MIT peers) | shadow | Signals, ownership, DOM and server rendering. The full UI loads `@satrain/element/mount` on demand |
| `react`, `react-dom` (MIT) | element | The editor is drawn with React, and a page in Vue, Svelte or plain HTML has none. An app that has React 18.3 or 19 shares its own. In `react` they are peers |

A new dependency needs a row here. Ids, search folding, diffs, plurals, DOCX, XLSX and ZIP are our own code. So are the icons.
