import { afterAll, beforeAll, vi } from "vitest";

// Code fetched after mount may still be on its way when a short file ends: its page must not go before it has arrived.
afterAll(() => vi.dynamicImportSettled());

// jsdom has no layout engine: ProseMirror measures through these when scrolling the selection into view.
const empty = (): DOMRect =>
  ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  }) as DOMRect;
const none = (): DOMRectList =>
  ({
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {
      /* no rects */
    },
  }) as unknown as DOMRectList;
if (typeof Range !== "undefined") {
  Range.prototype.getBoundingClientRect ??= empty;
  Range.prototype.getClientRects ??= none;
}
if (typeof Element !== "undefined") {
  Element.prototype.getClientRects ??= none;
  Element.prototype.scrollIntoView ??= () => undefined;
}

// The paste pipeline, the edge keys, the #tag / @due scanners, the emoji catalog, the embed view, the audio player, the rules for media that fails, the journal and the saving of comments are lazy chunks in the browser; tests paste and type
// synchronously, so load them first. A file that tests the waiting path sets `satrainColdChunks` at its top level
// (collection runs before this hook).
beforeAll(async () => {
  if (Reflect.get(globalThis, "satrainColdChunks") === true) return;
  const [cleaner, cells, edges, tag, due, inline, embed, media, loader, journal, comments] =
    await Promise.all([
      import("../src/paste/load.ts"),
      import("../src/paste/load-cells.ts"),
      import("../src/features/behaviors/edge-keys.ts"),
      import("../src/features/tag/index.ts"),
      import("../src/features/due/index.ts"),
      import("../src/features/inline/index.ts"),
      import("../src/features/embed/index.ts"),
      import("../src/features/media/view.ts"),
      import("../src/features/media/loader.ts"),
      import("../src/journal/wire.ts"),
      import("../src/comments/api.ts"),
    ]);
  await Promise.all([
    cleaner.pastePipeline.load(),
    cells.cellPaste.load(),
    edges.edgeKeys.load(),
    tag.tagScan.load(),
    due.dueScan.load(),
    inline.emojiData.load(),
    embed.embedViewChunk.load(),
    media.audioPlayerChunk.load(),
    media.mediaFailureChunk.load(),
    loader.mediaDriver.load(),
    journal.journalCode.load(),
    comments.commentSaving.load(),
  ]);
});
