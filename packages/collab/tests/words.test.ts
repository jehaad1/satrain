import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { missing, plain, putBack } from "../src/words/letters.ts";

/** Emojis that share a half with each other, so that a comparison by halves finds a match inside them. */
const words = fc.array(fc.constantFrom("a", "b", " ", "👦", "👧", "👩‍👩‍👧", "🐦", "م"), {
  maxLength: 9,
});
const HALF = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|\uFFFD/;

function copyWith(text: string): Y.XmlElement {
  const copy = new Y.XmlElement("paragraph");
  new Y.Doc().getXmlFragment("page").insert(0, [copy]);
  copy.insert(0, [new Y.XmlText(text)]);
  return copy;
}
/** These letters go into the copy; who wrote them does not matter here. */
function put(copy: Y.XmlElement, text: string, keep: readonly boolean[], known: boolean): void {
  const ids = text.split("").map((_, clock) => ({ client: 1, clock }));
  putBack(copy, { text, keep, ids }, known, () => undefined);
}
const textOf = (copy: Y.XmlElement): string => {
  const [text] = copy.toArray();
  return text instanceof Y.XmlText ? plain(text) : "";
};

describe("EC-SYN-47 · letters that are put back never cut a character in half", () => {
  it("whatever stands there, known or not", () => {
    fc.assert(
      fc.property(words, words, words, words, fc.boolean(), (before, mine, after, there, known) => {
        const text = [before, mine, after].map((part) => part.join("")).join("");
        const from = before.join("").length;
        const to = from + mine.join("").length;
        const copy = copyWith(there.join(""));
        put(
          copy,
          text,
          text.split("").map((_, i) => i >= from && i < to),
          known,
        );
        expect(textOf(copy)).not.toMatch(HALF);
        if (known) expect(textOf(copy)).toContain(mine.join(""));
      }),
    );
  });

  it("an emoji that shares a half with the one beside it", () => {
    const copy = copyWith("I am 👦");
    put(copy, "I am 👧", [..."I am "].map(() => false).concat(true, true), false);
    expect(textOf(copy)).toBe("I am 👧👦");
  });

  it("what one copy has and the other has not is told in whole characters", () => {
    fc.assert(
      fc.property(words, words, (one, other) => {
        const was = one.join("");
        const gone = missing(was, other.join(""));
        expect(
          was
            .split("")
            .filter((_, i) => gone[i])
            .join(""),
        ).not.toMatch(HALF);
      }),
    );
  });

  it("two people wrote on after the same words: both are there, with a space between", () => {
    const both = (was: string, is: string): string => {
      const copy = copyWith(is);
      put(copy, was, missing(was, is), false);
      return textOf(copy);
    };
    expect(both("The line from Ada", "The line and Bob")).toBe("The line from Ada and Bob");
    expect(both("a new word", "a word")).toBe("a new word");
    expect(both("a word more", "a word")).toBe("a word more");
    expect(both("يوم جديد", "يوم طويل")).toBe("يوم جديد طويل");
  });
});
