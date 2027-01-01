import { expect } from "vitest";
import type { SatrainEditor } from "../src/index.ts";
import { closeHistory, redoDepth, undoDepth } from "../src/kernel/index.ts";
import { behindCaret, blockWith, caretBehind, linesWithWords } from "./undo-cases.ts";

/** He moves the line I wrote in, and writes in it too. My undo takes my letters out where they are now, and only those. */
async function undoInALineHeMoved(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const depths = (): readonly number[] => [undoDepth(a.tiptap.state), redoDepth(a.tiptap.state)];
  const rest = ["two words", "a", "b"];
  caretBehind(a, "one");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("0"));
  a.tiptap.view.dispatch(closeHistory(a.tiptap.state.tr));
  caretBehind(a, "three");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" ABC"));
  await same();
  expect(depths()).toEqual([2, 0]);
  b.blocks.move(blockWith(b, "three ABC").id, { before: blockWith(b, "one0").id });
  caretBehind(b, "thr");
  for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
  await same();
  for (let i = 0; i < 2; i++) {
    a.commands.undo();
    await same();
    expect(linesWithWords(b)).toEqual(["thrBOBee", "one0", ...rest]);
    expect(behindCaret(a, 8), "my caret is where my letters were").toBe("thrBOBee");
    expect(behindCaret(b, 3)).toBe("BOB");
    expect(depths()).toEqual([1, 1]);
    a.commands.redo();
    await same();
    expect(linesWithWords(b)).toEqual(["thrBOBee ABC", "one0", ...rest]);
    expect(depths()).toEqual([2, 0]);
  }
  // The step before it still finds its place.
  a.commands.undo();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["thrBOBee", "one", ...rest]);
  a.commands.redo();
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["thrBOBee ABC", "one0", ...rest]);
}

/** He moves a block that I made: with nothing of his in it, it goes. With his words in it, only mine go. */
async function undoOfABlockHeMoved(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const page = linesWithWords(a);
  for (const his of ["", "BOB"]) {
    const { length } = a.blocks.list();
    const made = { type: "heading", content: [{ type: "text", text: "mine" }] };
    a.blocks.insert(made, { after: blockWith(a, "one").id });
    await same();
    b.blocks.move(blockWith(b, "mine").id, { after: blockWith(b, "three").id });
    caretBehind(b, "mi");
    if (his) b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(his));
    await same();
    expect(linesWithWords(a)).toContain(`mi${his}ne`);
    a.commands.undo();
    await same();
    expect(linesWithWords(b).filter((line) => line !== his)).toEqual(page);
    expect(linesWithWords(b).includes("BOB")).toBe(his !== "");
    expect(b.blocks.list()).toHaveLength(length + (his ? 1 : 0));
    a.commands.redo();
    await same();
    expect(linesWithWords(b)).toContain(`mi${his}ne`);
    a.commands.undo();
    await same();
  }
}

/** He deletes the line I wrote in and undoes that: the letters are the ones they were, and my undo finds mine. */
async function undoInALineThatCameBack(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "a", "b"];
  caretBehind(a, "three");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("AB"));
  await same();
  b.blocks.remove(blockWith(b, "threeAB").id);
  await same();
  expect(linesWithWords(a)).toEqual(["one", ...rest]);
  b.commands.undo();
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "two words", "three", "a", "b"]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "two words", "threeAB", "a", "b"]);
}

/** He erases a part of the line with my letters in it and undoes that: they are the ones they were. */
async function undoOfLettersThatCameBack(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "three", "a", "b"];
  caretBehind(a, "on");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("AB"));
  await same();
  caretBehind(b, "onAB");
  const { from } = b.tiptap.state.selection;
  b.tiptap.view.dispatch(b.tiptap.state.tr.delete(from - 3, from));
  await same();
  expect(linesWithWords(a)).toEqual(["oe", ...rest]);
  b.commands.undo();
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", ...rest]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["onABe", ...rest]);
}

/** I undo while my letters are erased, and he brings them back. With my redo they are mine again, and my undo takes them. */
async function undoWhileMyLettersWereGone(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "three", "a", "b"];
  caretBehind(a, "on");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("AB"));
  await same();
  caretBehind(b, "onAB");
  const { from } = b.tiptap.state.selection;
  b.tiptap.view.dispatch(b.tiptap.state.tr.delete(from - 3, from));
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["oe", ...rest]);
  b.commands.undo();
  await same();
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["onABe", ...rest]);
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", ...rest]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["onABe", ...rest]);
}

/** His undo of bold writes my two letters again where they are. They stay mine. */
async function undoAfterHisUndoOfBold(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "three", "a", "b"];
  caretBehind(b, "one");
  b.selection.set(b.tiptap.state.selection.from - 3, b.tiptap.state.selection.from);
  b.commands.toggleBold();
  await same();
  caretBehind(a, "on");
  for (const letter of "AB") a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(letter));
  await same();
  b.commands.undo();
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", ...rest]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["onABe", ...rest]);
}

/** He pastes some words, I write two letters into them, and he takes his words back. What is left is still mine. */
async function undoInWhatHeTookBack(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "three", "a", "b"];
  caretBehind(b, "one");
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(" pasted"));
  await same();
  caretBehind(a, "pas");
  for (const letter of "AB") a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(letter));
  await same();
  b.commands.undo();
  await same();
  expect(linesWithWords(a)).toEqual(["oneAB", ...rest]);
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", ...rest]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["oneAB", ...rest]);
}

/** He erases from the line above up to behind the letter I wrote, and undoes that: few letters, and still the old ones. */
async function undoOfALetterThatCameBackWithALine(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["three", "a", "b"];
  caretBehind(a, "tw");
  a.selection.set(a.tiptap.state.selection.from - 1);
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("X"));
  await same();
  expect(linesWithWords(b)).toEqual(["one", "tXwo words", ...rest]);
  caretBehind(b, "on");
  const { from } = b.tiptap.state.selection;
  caretBehind(b, "tX");
  b.tiptap.view.dispatch(b.tiptap.state.tr.delete(from, b.tiptap.state.selection.from));
  await same();
  expect(linesWithWords(a)).toEqual(["onwo words", ...rest]);
  b.commands.undo();
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "two words", ...rest]);
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "tXwo words", ...rest]);
}

/** EC-UND-25: my undo in what somebody else moved, or took away and brought back. */
export const IN_WHAT_HE_MOVED = [
  ["EC-UND-25 my undo takes my letters out of a line he moved", undoInALineHeMoved],
  [
    "EC-UND-25 my undo takes my letters out of a line that he brought back",
    undoInALineThatCameBack,
  ],
  [
    "EC-UND-25 my undo takes my letters out of a part of a line that he erased and brought back",
    undoOfLettersThatCameBack,
  ],
  [
    "EC-UND-29 my letters were erased when I undid them, and he brought them back: my redo and my undo know them",
    undoWhileMyLettersWereGone,
  ],
  [
    "EC-UND-30 I wrote two letters into words that he pasted and takes back: they stay, and my undo takes them",
    undoInWhatHeTookBack,
  ],
  [
    "EC-UND-31 one letter of mine goes with the end of the line above and comes back with it: my undo takes it",
    undoOfALetterThatCameBackWithALine,
  ],
  ["EC-UND-25 my undo finds my letters after his undo of bold", undoAfterHisUndoOfBold],
  ["EC-UND-25 my undo takes a block away that he moved", undoOfABlockHeMoved],
] as const;
