import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { putBack } from "../src/words/letters.ts";

/** An emoji is two units of a string. A change that cuts between them breaks it, and only where it is made. */
describe("EC-SYN-43 · formats that come back never cut a character", () => {
  const words = "a 👩‍👩‍👧 b 👍";

  const line = (): { doc: Y.Doc; paragraph: Y.XmlElement } => {
    const doc = new Y.Doc();
    const paragraph = new Y.XmlElement("paragraph");
    const text = new Y.XmlText();
    doc.getXmlFragment("page").insert(0, [paragraph]);
    paragraph.insert(0, [text]);
    text.insert(0, words);
    return { doc, paragraph };
  };

  // Every unit alone, so that a half is formatted before, and without, its other half.
  for (let unit = 0; unit < words.length; unit++)
    it(`a format that was on unit ${unit} goes on the whole character`, () => {
      const { doc, paragraph } = line();
      const other = new Y.Doc();
      Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
      putBack(
        paragraph,
        {
          text: words,
          keep: Array<boolean>(words.length).fill(false),
          ids: [],
          formats: new Map([[unit, { bold: {} }]]),
        },
        true,
        () => undefined,
      );
      Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
      const here = doc.getXmlFragment("page").toString();
      expect(here.replace(/<\/?[a-z]+>/g, "")).toBe(words);
      expect(here).toContain("<bold>");
      expect(other.getXmlFragment("page").toString()).toBe(here);
    });
});
