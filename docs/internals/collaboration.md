# Collaboration

Live editing, cursors, comments and versions. The editor does not know a transport. It knows an adapter.

## 1. Which one

| | No sync | `yjsSync` | `convexSync` |
| --- | --- | --- | --- |
| Several people at once | No | Yes, CRDT | Yes, operational transform |
| Cursors of others | No | Yes | Approximate: block and offset |
| Offline | Local journal | Yes, with persistence | A queue of steps |
| Undo | ProseMirror | Yjs | ProseMirror |
| Data is in | Your database, as JSON | Your Yjs provider | Your Convex database |

The interface follows `adapter.capabilities`.

## 2. The adapter

`SyncAdapter` is in `packages/core/src/sync/types.ts`. It contributes extensions, and has a `status`, a number of `pending` changes, `flush()` and `destroy()`. The editor that attaches an adapter owns it. In React StrictMode a second editor is created and never mounted, so attaching happens on mount.

`PresenceAdapter` has the other people and takes the state of this person. A selection is a `StableRange`: block ids and offsets, not positions.

## 3. Yjs

```ts
const sync = yjsSync({ doc, provider, user: { id: "u1", name: "Sara" } });
```

It works with any provider that has the events of y-websocket or Hocuspocus. `yjsStorePersistence` keeps the document in a `KeyValueStore`.

### 3.1 Rules

1. Undo is the one of the editor, as without a sync (§4.1). The undo of Yjs is not used: it goes by letters and elements, so the undo of a split, a list, a toggle or a table row tore words of others apart or left half a table.
2. Block ids are never assigned inside a remote change. An appended change there would reach ProseMirror and not Yjs, and the two would differ. Repairs run in a separate local transaction.
3. A client with an older schema becomes read-only when a newer one is in the document.
4. When the server refuses, the editor becomes read-only and keeps what was not sent.
5. What others write never passed the check at load. `core/src/sync/clean.ts` puts right what could stop a page (a number out of its range, a list where none belongs), in elements, marks and steps. Words stay as they are, also odd ones, because every page has to be the same. Addresses, colors and styles are checked where they are drawn.

### 3.2 The first content

Two people who open an empty document must not both fill it. Only the client that created the document passes `seed: { creator: true, … }`, and it writes only after the first sync and only if the document is still empty.

### 3.3 A block that moves while somebody writes in it

Yjs has no "move". A block that is moved or converted is deleted and written again, from what its mover had seen, and what others wrote in it at that moment is deleted with it. Five parts keep those words:

1. `write-page.ts` finds blocks by their id and not by their place. Only a block that moved is written again. When a line and a long table change places, it is the line that moves.
2. Whoever deletes an element writes down in `satrain-meta` how much of each author they had seen (`seen:<client>`; it is told if it was an undo). Beside it stands a ring of 32 notes, `went:<client>:<0..31>`, with the ids of the blocks that went and what their author had seen then. Deletions with nothing heard in between share a note (up to 16 blocks), because what was seen is the same for all of them. The notes of people who left stay, the newest 64: somebody who was away may still bring words for what they deleted.
3. `keep-writing.ts` runs on each screen before a change is shown. Letters of my own that the other person had not seen go into the copy, which is the block with the same id. When the line was joined with another one there is no such copy, and they go beside the letters they were written beside (the `cut:` notes of §4.1 say where those are now). A new item goes into the list at its new place. A block that was deleted altogether comes back when at least 12 letters were written in it unseen. One letter is enough when it is one that whoever deleted knew from another place and did not delete there: two people may each join a line into the other one's, and nobody meant to take either away. When it went with an undo or a redo, one letter is enough, because nobody meant to take that away: the note names the last 64 blocks that went so (`undone`). An older client does not write this, and with it the limit is 12. The same goes for one text of a line that is still there: two people who begin in one empty line make two texts, and whoever writes the line next leaves one of them. Without a `seen:` note (older editors write none for a text) nothing is put back there, because it is not known what was taken out on purpose. What is no letter (a mention, an emoji, a formula) and the look of words go along too. `binding.ts` gives the kinds of the host schema to `keep-writing.ts`, so a mention is not taken for a block, and a mark the new block does not allow is left out.
4. When two people move one block at the same moment, it is there twice. In the next repair one of the two stays, with the words of both. Of a line and the toggle that was made of it the toggle stays, and the words go into its title. When a block of another kind has the id of a line, the line gets a new id and stays the element it is: written anew, it would take along the letters that somebody puts in it at that moment.
5. Whoever wrote the words may have closed the page before the change of the other one reached them. Then the one who removed the block carries them over (`words/late.ts`). Yjs forgets what is deleted at once, so each editor keeps what is in the blocks it removed (its `went:` notes name them, also after a reload), and the room server keeps what is in any block that went until the room closes. Words that come in too late wait while their writer is here, because what the writer does is more exact, and are carried over when the writer is away or leaves. Each writer is looked at alone: of two who wrote there one may have left. Letters that a repair wrote again still belong to who wrote them first (`firstOf`).

A line can lose its words to another line first and go afterwards, empty: Enter at its beginning, then Backspace in what was left. Its old letters still have their numbers, and the `cut:` notes say where they are now, so what somebody wrote there meanwhile goes beside them (`lettersEver`). From an empty line that somebody takes away, one letter is enough to bring it back.

A block that is deleted for good while somebody writes in it takes their caret along. `core/src/sync/own-line.ts` (both engines) remembers the place, and the next key begins a line of their own there. Until then nothing is added.

Words that are taken away at one place and written at another by the same change (a move, a conversion, an undo that puts back what others wrote) take the carets in them along. `core/src/sync/go-along.ts` finds the letter a caret stands behind by the letters around it, for the person who writes there and for everybody who sees their caret.

Some of this has to compare text, because a copy has new letters. In doubt a word is there twice and not gone. Letters that Enter takes into a new line are known by their numbers (`words/twins.ts`), so two people who press it in one line at the same moment do not write its end twice. A client from before this writes no such note, and with it in the room the end can still be there twice. When one update brings several deletions of one person, each lost line is judged by the note that names it, or that names the nearest block around it. When somebody deleted and heard something new more than 32 times between two updates, the oldest are judged by the last note, and words written unseen in those lines can go.

The look of words has the same trouble: a bold given at the moment of an Enter goes to the old letters, and the new line has copies without it. Each editor remembers the formats that were given, by the number each letter had at first (`words/looks.ts`), and whoever gave one brings it to the copies of those who had not seen it. For that, everybody who writes letters again notes how much they had seen of the others (`look:<client>` in `satrain-meta`, `words/signed.ts`), and so does whoever gives a format in a line that letters have left. A format that was heard but is not where it belongs yet counts as not seen for 10 s. When whoever gave it has left, whoever wrote the copy does it, and else the first one who is here. The other way round, letters that somebody joins to a line stand before the end of a bold that was given up to the end of it, and get it too. The end knows behind which letter it was put (`origin`), so what stands between loses it again (`spread`).

Whoever may only read follows like everybody else: `mode-guard.ts` judges what is done on this page and never what comes from outside. A repair waits for somebody who may write.

What is in the shared document may come from a client that is older, newer or not an editor at all. `core/src/sync/clean.ts` (`@satrain/core/engine` has it for adapters) puts values right as a load would, and a block that cannot be made gives its content (`sharedNode`). The same check runs on what a person puts in here (`same-for-all.ts`), so the writer and the others have one page. Blocks inside each other are drawn to 100 levels. What is deeper is taken apart from the inside out before it is written again (`words/deep.ts`), a few hundred levels in one change.

A merge may leave a block without the one around it until the repair (the inside of a toggle whose toggle somebody took away). The page people see then has other blocks than the document, and its lines are found by their ids (`sameNumbers` in `binding.ts`). A letter that comes in at that moment needs its number, or every editor would write it again with the next key.

A repair has to be the same whoever makes it, because the turns are only a courtesy: after a break or a crash two editors may both think that it is theirs. Cells that fill a hole in a table (`features/table/repair.ts`) get their id from the table, the row and the place, and `sync/fillers.ts` joins the ones that were made twice. With new ids for each, two repairs made four cells, the other rows were too short then, and the table doubled with every round until the page froze.


### 3.4 Rooms

`roomSync` and `useRoom` are a provider, a store on the device and the first content in one. `createRoomServer` is the other side. A change counts as saved only when the server has stored it. The server compacts a room when it empties, and reads the store again before it does: another process may have stored more in the meantime.

A client id belongs to the line that brought it first (`people.ts`), so nobody can speak for the presence of somebody else. Clients of y-websocket send back what they hear, so a foreign id is left out and the line stays open. Who comes back over a new line while the old one still seems open is not heard yet. When the old one is gone, after 30 s at most, the server asks the lines that spoke for that id who is there (`queryAwareness`), and the first to answer has it. What they said before is not kept. An id is no proof of who somebody is: a server that has to be sure of names compares them with its own session. What waits for a room to open has a limit in total.

## 4. Convex

`convexSync({ api, … })` takes an object with the functions of your backend: `create`, `getSnapshot`, `submitSnapshot`, `getSteps`, `submitSteps` and `watch`. The package does not import Convex. [`apps/examples/convex-reference`](../../apps/examples/convex-reference) has a backend.

- Steps are strings to the server. It appends them only when the version matches, and otherwise the client pulls and sends again.
- The first content gets its block ids before it is stored, so that everyone starts with the same ids.
- A network error means offline and is tried again with growing pauses. An answer with a status goes to `error`. A refusal stops the retries.
- `transportPresence` carries cursors over any channel, with a lifetime for each entry.
- Permissions are checked in your functions. `mode` in the editor is only the interface.

The adapter is tested against a model of the backend and not against a live deployment.

### 4.1 Undo with other people here

It is the same for Yjs and for steps. An undo takes back what I did and never what somebody else wrote.

The history of the editor works by place. A new block goes with everything in it, and a block that moves back is the copy from before. So each letter has a number that it keeps wherever it goes (`core/src/sync/undo-letters.ts` and the files it uses). The numbers stand beside the page and never in it.

- `letter-ids.ts` keeps the numbers of a line, `follow.ts` finds which letter is which after a change, and `steps.ts` keeps for each step what it wrote and what it took away.
- With steps, a letter that a change leaves alone is known from the change itself. One that was taken away and written again in the same change is looked for among those that went: first in the line with the same id, then as a run of the same letters. When very much changed at once (over a million comparisons, about a thousand letters on each side) only whole lines and rows of eight letters or more are looked for in other lines. A shorter word that went to another line in such a change counts as new, and an undo of somebody else does not know it.
- With Yjs the number is the id a letter was first written with (`collab/src/words/numbers.ts`). A letter that is written again gets another id from Yjs, so the change leaves a note in `satrain-meta` (`cut:<client>-<clock>`): this many letters from here are those ones. A note has numbers only.
- `words-back.ts` puts an undo right: each line gets the letters that were on the page before it, without those this step wrote, and with those it took away that are not back already. Blocks that went as a whole come back with what others wrote in them (`blocks-back.ts`), and carets follow their letter (`go-along.ts`).
- `last-look.ts` is the net under it. It compares the page before the undo with the one after it, by number only, and puts back every letter and block of others that is missing. It should never have anything to do: when it does, the transaction has the meta `satrain:lastLook`, and the random tests are red.

The notes do not grow without end. With more than 500 of them, or more than 4,000 copies in them, those about letters that are gone go; with twice as many the oldest go as well, down to that. A name in a map of Yjs is never let go of, so the name of a note of mine that went is used for the next one. An author is written as `-1` when it is the one in the name of the note and as `-2` when it is the one of the copy before, and a place as `-1` when it is right behind the copy before: written out they took twice the room. A letter whose note goes has its Yjs id as its number from then on, and every editor that is open tells its undo steps so (`forgotten` in `words/twins.ts`). An undo from before that still knows its letters. Only somebody who is away at that moment and wrote the same letters again can bring them back twice.

One person changed a page of 40 lines, one change in five a move and one in five an Enter or a join, with letters put in at random places (the worst case for the notes). The numbers are for the whole stored page:

| Changes | Stored, with notes | Without | Opens in, with notes | Without |
| --- | --- | --- | --- | --- |
| 1,000 | 44 KB | 17 KB | 13 ms | 9 ms |
| 10,000 | 221 KB | 141 KB | 37 ms | 18 ms |

`SATRAIN_CHANGES=10000 SATRAIN_SIZES=<file>` with `collab/tests/notes-life.test.ts` measures them again. What happens when the notes are not what one expects:

| Case | What happens | Test (EC-UND-23) |
| --- | --- | --- |
| An older client that writes no notes is in the room | The words of both are there once, whoever moves, splits or undoes | `notes-life.test.ts` |
| A page from before, or one whose notes are gone | An undo takes my letters only | `twins.test.ts` |
| The limit is reached | The oldest notes go, and an undo from before still knows its letters | `twins.test.ts`, `notes.test.ts` |
| A note makes no sense, or claims millions of letters | It is left out and costs nothing | `twins.test.ts` |

When somebody else moved the block I wrote in, the history has lost the place and does nothing. Then `by-number.ts` takes out the letters and blocks of that step where they are now. It never writes anything. Letters that somebody takes away and brings back with an undo are known again in the line they were in, for the last 400 lines (`gone` in `undo-letters.ts`). With Yjs the notes say which they are. With steps nothing does, so there it takes three in a row or the whole line: one or two may as well be typed anew, and they count as new. (Unless they come back together with the border of a block: nobody types that.) Letters that a change replaces with the same ones in the same place (an undo of bold) stay the ones they were, however few. So do letters that stood in a piece an undo takes away: the undo takes all of it and writes those of others again in the same change. That step has the `structure` flag of ProseMirror, which means here that it writes nothing new (`inTheirPlace` in `follow.ts`). An older editor reads the flag and does what it did before. For the redo, the history needs a step of its own in that undo, so `features/history/index.ts` runs it once more with a step that changes nothing. When somebody moved the line before they saw my undo, my letters are back with it. A redo has nothing to write then, but it counts them as its own, so the next undo takes them. So it does with those it had no place for, when somebody else brings their line back. The same with letters that somebody had erased when I undid them and brought back later: the undone step remembers them (`away`).

An undo has limits. It goes back 200 steps. With steps it leaves one or two letters of mine that somebody erased and brought back. In a block that somebody else moved it does nothing when the step also took words away or changed a format, and a redo does nothing when the block was moved between the undo and the redo and its letters are not back. Nothing is lost then, and the next undo goes on with the step before it.

The history has this as a part of the undo, so a redo and the next undo work as before. The library does not tell its older steps when something is added to an undo, and they would then delete other letters: `features/history/index.ts` tells them. A redo may delete again what I had deleted myself.

With steps, a change that somebody made without having seen mine is put on top of it by place, and what I wrote inside a piece it replaces would go. `sync/keep-edits.ts` compares the page of each side with the one both came from, block by block, and puts such words back. A block and the line in it that has no id of its own (the title of a toggle) are one line. It writes only what is missing, because somebody may be writing in the same line. What it cannot know it leaves: letters written inside of words that somebody erases at that moment go with them.

Behind it `sync/each-once.ts` looks at single letters. Every letter of the page that the server confirmed last gets a number, and the steps of both sides are followed from there. So it is known which letters have to be on the page, whatever became of their lines: one that is missing goes back beside the letter it stood beside, and a second copy goes. On the page after the rebase each letter is followed back through the steps to the page it came from (`rebased.ts`), so equal words in two lines are not taken for each other. Only what the repair wrote is compared by its words. Letters under another number that are the same as the missing ones are taken for them (`findAgain`), and a mention that became its name counts as there. It costs about 70 ms on a page of 10,000 blocks, and it runs only when one of the changes takes away or moves a block.

The look of each letter is put together from three pages: the one both started from, mine and theirs (`same-look.ts`). What only one side changed counts. The letters of each side are followed through its steps as one change first, and step by step for those that are not recognized so (`after-steps.ts`).

A step of ours may not fit any more after theirs: a new heading, say, whose line somebody moved away. The library puts it in all the same and throws when it works out how to take it back, again at every try, and that client never synced again. `receiveSteps` in `kernel/collab.ts` leaves such a step out.

Two more rules of `keep-edits.ts`. Of a new line that is on the page twice, its writer's own text counts and never the longer copy, which can be the older one (`came-along.ts`). A line that somebody broke more than once is taken as complete only when it and the new lines behind it say exactly what both wrote (`broken-line.ts`).

Where the caret goes: the edit map and the numbers of the letters decide (`shared-doc.ts`, `go-along.ts`). Words are compared only inside a piece that was replaced, or where the repair wrote my own words again (`caret-line.ts`).

Measured on December 28 with four lines of six letters, two people offline, every letter used once. One only sorts, moves, adds and the other does up to four things of any kind: 0 of 4,500 runs lost or doubled a letter. Each does one thing: 0 of 1,000 lost or doubled one, 1 brought an erased letter back. Both do up to four things of any kind: none of 1,000 lost a letter, 9 doubled some, 29 brought some back. Both only write, erase and break lines, up to three times each in the same few letters: 10 of 1,000 lost some.

A toggle made in the first line of a list item is not the block it was made of, because the item needs a line before it. When somebody else moves it and I undo, its words can be there twice.

## 5. Presence

Other people's carets, names and selections are drawn over the text, in a layer beside it, and never in it: an element between two letters breaks the joining of Arabic, moves words and ends a composition. A selection is mixed into the page (`multiply`, in the dark theme `screen`), so the words under it keep their color. The code is a chunk of its own that loads only for an editor with `sync.presence`.

- A person publishes blocks and offsets. Between two messages their place is mapped through every edit here. A message that repeats the old offsets does not pull the caret back.
- People who move cost no transaction. The layer measures once per frame at most, and only when something changed.
- While blocks glide to a new place the caret is measured in every frame.
- A caret glides when its owner moves along the line, and is simply there when the page changed around it.
- The name shows when somebody comes, moves or types and goes after about two seconds. It shows again when the pointer is on the caret. Names of people at one place stand on each other.
- After an edit by somebody else, the own place is published again only when it was quiet for half a second: the others follow it by themselves.
- A color is used only when it is a hex color. The text on it is black or white, whichever reads better. Without a color from the host, a person gets one of eight by their id, or the next one that nobody in the room has.

`<Editor sync>` shows above the text who is here (`People`) and if everything is saved (`SyncStatusIndicator`). A short state is not shown: a save on a good line is over before anybody could read it.

## 6. Comments

### 6.1 Model

The document has only a `comment` mark with a thread id. Threads and replies are in a `CommentStore` that you provide. A thread is anchored to text, to a block or to the page. The body of a comment is a small document.

In a room (`useRoom`, `createRoom`) the threads are in the same Yjs document as the text, through `yjsCommentStore`. Each thread is a map with an array of comments, and each reaction is a key made of the emoji and the person, so two people who react at the same moment both count. Deleting a thread only empties it: an answer that arrives later brings it back with that answer. Data with the wrong shape is left out when it is read. The names and colors of the authors are kept once, beside the threads, because an author may be away. The adapter offers the store as `sync.comments`, and a store in the option `comments` goes before it.

A comment on a line of text is on its words, also when the block menu or only a caret asked for it. Blocks without words of their own (a picture, a table, a callout) have a thread anchored to the block id and nothing in the document. The sign at their corner is drawn over the text (`react/src/comments/block-threads.tsx`).

Whether a thread is resolved or open on the screen is not in the document. The page elements of the text are told (`comments/looks.ts`), without a transaction.

### 6.2 Rules

| Case | What happens |
| --- | --- |
| Threads overlap | The text has several marks |
| The text of a thread is deleted | The thread stays, listed as detached with its quote |
| The text is copied | The copy has no thread. Cutting and pasting in the same editor keeps it |
| Mode `commentOnly` | Only adding and removing the comment mark is allowed |
| Export | Comments are left out |
| Undo | Adding a comment is not an undo step |

`can()` hides buttons. The server must check again.

## 7. Versions and differences

`diffDocs(before, after)` compares by block id. `saveVersion`, `restoreVersion` and `createMemoryVersionStore` are the base for a history, and `@satrain/react` has the panel. Restoring is one undo step.

## 8. Saving without sync

`createSaveQueue` sends the latest content, one request at a time, with retries, and saves when the page is hidden. A conflict is reported with the other version, and `mergeDocuments` merges by block. The recipe is [autosave and recovery](../recipes/autosave-and-recovery.md).

## 9. Tests

Two to five simulated clients make random edits over a network that delays, repeats and drops. All must end with the same document, with unique ids. The seeds are random. Other tests cover the first content, version skew, denied access and presence during composition.

Undo has a test of its own for each engine: `undo-others.test.ts` in `core` (steps) and in `collab` (Yjs), with 2 and 3 people, on a plain page and on one with lists, a table, a toggle and a callout. `core/tests/witness.ts` follows every letter and knows nothing of the numbers. It is red when an undo takes a letter of somebody else away, when a letter is there twice, when one is gone at the end that nobody took away, when a caret leaves its letter, when an undo changes nothing although letters of its step are on the page, and when the last look had something to do.

| Variable | What it does |
| --- | --- |
| `SATRAIN_FUZZ_RUNS` | Runs for each of the four cases |
| `SATRAIN_FUZZ_SEED` | Repeats a seed, or several with commas |
| `SATRAIN_FUZZ_LOG` | A file that gets one line for each run that ended, `green` or `RED` with the reason. A red run does not stop the others then |
| `SATRAIN_FUZZ_STOP` | The first red run is the last one, also with a log |
| `SATRAIN_FUZZ_CLIENTS` | The Yjs numbers of the authors, with commas, as the report of a red run has them |
| `SATRAIN_FUZZ_SHOW` | The report of a red run has the page after every change |

A run with Yjs draws the numbers of its authors anew, and who comes first at one place goes by them. So a seed alone may be green the next time: give the numbers from the report too. `last-look.test.ts` breaks the undo on purpose and shows that the net alone keeps every word.
