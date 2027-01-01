import { expect } from "vitest";
import type { BlockId, SatrainEditor } from "../src/index.ts";
import { closeHistory, ReplaceAroundStep, Slice } from "../src/kernel/index.ts";
import { behindCaret, blockWith, caretBehind, caretInEmpty, linesWithWords } from "./undo-cases.ts";
import { IN_WHAT_HE_MOVED } from "./undo-moved.ts";

/** Undo twice: the first leaves a block for his words, and the second still finds its own place. */
async function undoTwice(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "three");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" ABC"));
  a.blocks.insert({ type: "heading", attrs: { level: 2 } }, { after: blockWith(a, "one").id });
  await same();
  caretInEmpty(b);
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("BOB"));
  await same();
  a.commands.undo();
  expect(linesWithWords(a)).toEqual(["one", "BOB", "two words", "three ABC", "a", "b"]);
  a.commands.undo();
  await same();
  expect(linesWithWords(a)).toEqual(["one", "BOB", "two words", "three", "a", "b"]);
  a.commands.redo();
  a.commands.redo();
  await same();
  expect(linesWithWords(a)).toEqual(["one", "BOB", "two words", "three ABC", "a", "b"]);
}

/** He erases and makes bold in a block I moved: my undo and my redo move it as it is now. */
async function undoOfAMove(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const line = (e: SatrainEditor, words: string): string => {
    let found = "";
    e.tiptap.state.doc.descendants((node) => {
      if (node.isTextblock && node.textContent === words) found = node.content.toString();
    });
    return found;
  };
  const erase = (behind: string, letters: number): void => {
    caretBehind(b, behind);
    const to = b.tiptap.state.selection.from;
    b.tiptap.view.dispatch(b.tiptap.state.tr.delete(to - letters, to));
  };
  a.blocks.move(blockWith(a, "two words").id, { after: blockWith(a, "three").id });
  await same();
  erase("two", 2);
  caretBehind(b, "words");
  const end = b.tiptap.state.selection.from;
  b.selection.set(end - 5, end);
  b.commands.toggleBold();
  await same();
  expect(line(a, "t words")).toBe('<"t ", bold("words")>');
  a.commands.undo();
  await same();
  expect(linesWithWords(a)).toEqual(["one", "t words", "three", "a", "b"]);
  expect(line(a, "t words")).toBe('<"t ", bold("words")>');
  erase("words", 1);
  await same();
  a.commands.redo();
  await same();
  expect(linesWithWords(a)).toEqual(["one", "three", "t word", "a", "b"]);
  expect(line(a, "t word")).toBe('<"t ", bold("word")>');
  erase("t word", 1);
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(a)).toEqual(["one", "t wor", "three", "a", "b"]);
  expect(line(a, "t wor")).toBe('<"t ", bold("wor")>');
}

/** I align a block and he joins it to the one before: there is nothing left to undo it on, and older steps still undo. */
async function undoOfAnAttribute(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "three");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" ABC"));
  a.blocks.update(blockWith(a, "two words").id, { attrs: { textAlign: "center" } });
  await same();
  caretBehind(b, "one");
  b.selection.set(b.tiptap.state.selection.from + 2);
  b.tiptap.commands.joinBackward();
  await same();
  expect(linesWithWords(a)).toEqual(["onetwo words", "three ABC", "a", "b"]);
  a.commands.undo();
  a.commands.undo();
  await same();
  expect(linesWithWords(a)).toEqual(["onetwo words", "three", "a", "b"]);
}

/** He goes on behind his last letter after each of my undos and redos, also when they take several of my changes back. */
async function writesOn(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  // With keys, as a browser sends them: the next key may begin a line of its own (EC-SYN-53), and here it must not.
  const write = (e: SatrainEditor, words: string): void => {
    const { view } = e.tiptap;
    for (const key of words)
      if (
        view.dom.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        )
      )
        view.dispatch(view.state.tr.insertText(key));
  };
  // The line I made is joined to the one before it again, with his words.
  caretBehind(a, "one");
  a.tiptap.commands.splitBlock();
  await same();
  caretInEmpty(b);
  write(b, "HE");
  await same();
  a.commands.undo();
  await same();
  write(b, "R");
  await same();
  expect(linesWithWords(a)[0]).toBe("oneHER");
  a.commands.redo();
  await same();

  caretBehind(a, "two words");
  a.tiptap.commands.splitBlock();
  write(a, "Mine");
  await same();
  caretBehind(b, "Mine");
  b.selection.set(b.tiptap.state.selection.from - 4);
  write(b, "BOB");
  await same();
  a.commands.toggleHeading?.({ level: 2 });
  await same();
  let his = "BOB";
  for (const what of ["undo", "undo", "undo", "redo", "redo", "redo"] as const) {
    a.commands[what]();
    await same();
    write(b, "+");
    his += "+";
    await same();
    expect(linesWithWords(a).join("|"), what).toContain(his);
  }
}

/** I move the line he writes in into a toggle that is closed for him. */
async function intoAClosedToggle(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "two words");
  a.commands.insertToggle();
  await same();
  const toggle = a.blocks.list().find((block) => block.type === "toggle");
  const inside = a.blocks.list().find((block) => block.parentId === toggle?.id);
  if (!inside) throw new Error("no line in the toggle");
  caretBehind(b, "one");
  a.blocks.move(blockWith(a, "one").id, { after: inside.id });
  await same();
  expect(behindCaret(b, 3), "the caret").toBe("one");
  expect(b.tiptap.view.dom.querySelector("[data-open]"), "he sees it").not.toBeNull();
}

/** I moved a line, and he joined it with the one before it, or deleted it: there is nothing left to move back. */
async function undoOfAMoveOfWhatIsGone(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const rest = ["two words", "a", "b"];
  a.blocks.move(blockWith(a, "three").id, { after: blockWith(a, "one").id });
  await same();
  caretBehind(b, "three");
  b.selection.set(b.tiptap.state.selection.from - "three".length);
  b.tiptap.commands.joinBackward();
  await same();
  expect(linesWithWords(a)).toEqual(["onethree", ...rest]);
  a.commands.undo();
  expect(linesWithWords(a)).toEqual(["onethree", ...rest]);
  await same();
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["onethree", ...rest]);

  a.blocks.move(blockWith(a, "two words").id, { before: blockWith(a, "onethree").id });
  await same();
  b.blocks.remove(blockWith(b, "two words").id);
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["onethree", "a", "b"]);
  // What I delete myself comes back to where I had moved it.
  a.blocks.move(blockWith(a, "onethree").id, { after: blockWith(a, "b").id });
  const moved = linesWithWords(a);
  a.blocks.remove(blockWith(a, "onethree").id);
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(moved);
}

/** He makes an item of the line that I had made a toggle, and writes in it. My redo cannot make the toggle there. */
async function redoOverAnItem(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  const write = (behind: string, letters: string): void => {
    caretBehind(b, behind);
    for (const letter of letters) b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
  };
  write("three", "BOB");
  await same();
  caretBehind(a, "threeBOB");
  a.selection.set(a.tiptap.state.selection.$from.start());
  a.commands.insertToggle();
  await same();
  write("thr", "Y");
  await same();
  a.commands.undo();
  await same();
  caretBehind(b, "BOB");
  b.commands.toggleBulletList();
  write("BO", "X");
  await same();
  a.commands.redo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "two words", "thrYeeBOXB", "a", "b"]);
}

/**
 * I did something around a line and undid it. He deletes the line and writes another one at that place. The step to redo
 * then ends before it begins: applied, it wrote his line twice, and no undo worked any more.
 */
async function redoAroundWhatIsGone(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "one");
  a.commands.toggleBold();
  a.tiptap.commands.insertContent("X");
  const { id } = blockWith(a, "two words");
  a.tiptap.state.doc.forEach((node, pos) => {
    const [from, to] = [pos, pos + node.nodeSize];
    if (node.attrs["id"] !== id) return;
    const around = new ReplaceAroundStep(from, to, from, to, Slice.empty, 0);
    a.tiptap.view.dispatch(closeHistory(a.tiptap.state.tr).step(around));
  });
  a.commands.undo();
  await same();
  const { state } = b.tiptap;
  state.doc.forEach((node, pos) => {
    if (node.textContent !== "two words") return;
    const other = node.type.create({ id: "OTHEROTHEROT" }, state.schema.text("quite another"));
    b.tiptap.view.dispatch(state.tr.delete(pos, pos + node.nodeSize).insert(pos, other));
  });
  await same();
  expect(() => a.commands.redo()).not.toThrow();
  await same();
  expect(linesWithWords(b)).toEqual(["oneX", "quite another", "three", "a", "b"]);
  // The older steps are still there. (With Yjs his line is mine with other words, and the first undo is that of the step.)
  a.commands.undo();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "quite another", "three", "a", "b"]);
}

/** I move a line and he breaks it in two. My undo makes it one line again, and my redo two: no half has all the words. */
async function redoOfAMoveOfTwoHalves(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  a.blocks.move(blockWith(a, "three").id, { startOf: "doc" });
  await same();
  caretBehind(b, "three");
  b.selection.set(b.tiptap.state.selection.$from.start());
  b.tiptap.commands.splitBlock();
  await same();
  caretBehind(b, "thr");
  for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
  await same();
  a.commands.undo();
  await same();
  a.commands.redo();
  await same();
  const words = linesWithWords(b).join("|");
  expect(words.split("thrBOBee")).toHaveLength(2);
  expect(words.replace("thrBOBee", "")).not.toMatch(/thr|BOB|ee/);
}

/**
 * He moves a line, so for me its words are from him. I make a toggle of it, take its beginning away together with the
 * end of the line before, and he writes in what is one line now. My undo makes two of it again.
 */
async function undoOfAJoinOfWhatHeMoved(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  b.blocks.move(blockWith(b, "three").id, { before: blockWith(b, "two words").id });
  await same();
  caretBehind(a, "three");
  a.selection.set(a.tiptap.state.selection.$from.start());
  a.commands.insertToggle();
  caretBehind(a, "one");
  const from = a.tiptap.state.selection.from;
  caretBehind(a, "thr");
  a.selection.set(from - 1, a.tiptap.state.selection.from - 1);
  a.tiptap.commands.deleteSelection();
  await same();
  caretBehind(b, "re");
  for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toEqual(["one", "threBOBe", "two words", "a", "b"]);
}

/** I undo and redo bold over words he writes in: his letters keep their order, and his caret its place. */
async function boldOverHisWords(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "two words");
  const end = a.tiptap.state.selection.from;
  a.selection.set(end - 5, end);
  a.commands.toggleBold();
  await same();
  const write = (words: string): void => {
    for (const letter of words) b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
  };
  caretBehind(b, "wor");
  write("HE");
  await same();
  a.commands.undo();
  await same();
  caretBehind(b, "HE");
  write("RS");
  b.selection.set(b.tiptap.state.selection.from - 2);
  await same();
  a.commands.redo();
  await same();
  expect(linesWithWords(a).join()).toContain("two worHERSds");
  expect(behindCaret(b, 2)).toBe("HE");
  a.commands.undo();
  await same();
  expect(linesWithWords(a).join()).toContain("two worHERSds");
  expect(behindCaret(b, 2)).toBe("HE");
}

/** I undo and redo that I erased words, and his one letter is in the middle of them: his caret stays behind it. */
async function erasedAroundHisLetter(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "two words");
  const end = a.tiptap.state.selection.from;
  a.selection.set(end - 6, end);
  a.tiptap.commands.deleteSelection();
  await same();
  a.commands.undo();
  await same();
  caretBehind(b, "two ");
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("X"));
  await same();
  for (let i = 0; i < 2; i++) {
    a.commands.redo();
    await same();
    expect(linesWithWords(a).join()).toContain("twoX,");
    expect(behindCaret(b, 1)).toBe("X");
    a.commands.undo();
    await same();
    expect(linesWithWords(a).join()).toContain("two Xwords");
    expect(behindCaret(b, 1)).toBe("X");
  }
}

/** He takes my line away and then back, and my redo came while it was gone: what I wrote is mine again all the same. */
async function redoWhileTheLineIsGone(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  caretBehind(a, "three");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" ABC"));
  await same();
  b.blocks.remove(blockWith(b, "three ABC").id);
  await same();
  b.commands.undo();
  await same();
  a.commands.undo();
  expect(linesWithWords(a)).toContain("three");
  b.commands.redo();
  await same();
  expect(linesWithWords(a).join()).not.toContain("three");
  a.commands.redo();
  await same();
  b.commands.undo();
  await same();
  expect(linesWithWords(a)).toContain("three ABC");
  a.commands.undo();
  await same();
  expect(linesWithWords(b)).toContain("three");
}

/** My redo writes in an empty line, and at that moment he takes the line away: he cannot have meant my words. */
async function redoInALineHeRemoves(
  a: SatrainEditor,
  b: SatrainEditor,
  same: () => Promise<void>,
): Promise<void> {
  a.blocks.insert({ type: "paragraph" }, { after: blockWith(a, "one").id });
  await same();
  caretInEmpty(a);
  const { id } = a.tiptap.state.selection.$from.parent.attrs as { id: BlockId };
  a.tiptap.view.dispatch(closeHistory(a.tiptap.state.tr));
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("ABCD"));
  await same();
  a.commands.undo();
  await same();
  expect(linesWithWords(b).join()).not.toContain("ABCD");
  a.commands.redo();
  b.blocks.remove(id);
  await same();
  expect(linesWithWords(a).filter((line) => line === "ABCD")).toHaveLength(1);
}

/** What two people do, for steps and for Yjs. */
export const TWO_PEOPLE = [
  ...IN_WHAT_HE_MOVED,
  [
    "EC-UND-20 my undo of joining a line he had moved leaves his words in one line only",
    undoOfAJoinOfWhatHeMoved,
  ],
  [
    "EC-UND-19 my redo of a move of a line he broke in two writes no word twice",
    redoOfAMoveOfTwoHalves,
  ],
  [
    "EC-UND-18 a step around a block that is gone does not break undo and redo",
    redoAroundWhatIsGone,
  ],
  ["EC-UND-17 my redo in a line he made an item of writes no word twice", redoOverAnItem],
  ["EC-UND-13 an undo behind one that left a block standing finds its place", undoTwice],
  ["EC-UND-14 what he erased and made bold in a block I moved stays so", undoOfAMove],
  ["EC-UND-32 my undo and redo of bold leave his letters in their order", boldOverHisWords],
  [
    "EC-UND-33 I erased words around one letter of his: his caret stays behind it",
    erasedAroundHisLetter,
  ],
  [
    "EC-UND-35 my redo finds no line, he brings it back, and my undo takes my words out",
    redoWhileTheLineIsGone,
  ],
  ["EC-SYN-106 my redo in an empty line he removes at that moment stays", redoInALineHeRemoves],
  ["EC-SYN-49 he writes on behind his words after every undo and redo", writesOn],
  ["EC-SYN-47 a closed toggle opens for who writes in the line moved into it", intoAClosedToggle],
  [
    "EC-UND-16 what somebody took away does not come back with my undo of its move",
    undoOfAMoveOfWhatIsGone,
  ],
  ["EC-UND-15 an attribute whose block is gone does not stop the undo", undoOfAnAttribute],
] as const;
