// @vitest-environment jsdom
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const T = build.text;
const open: SatrainEditor[] = [];
function mk(...blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
/** The text of every block that holds words, in order. */
function lines(e: SatrainEditor): string[] {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textBetween(0, node.content.size, "", "⏎"));
    return !node.isTextblock;
  });
  return out;
}
async function pasted(html: string, ...blocks: JSONObject[]): Promise<string[]> {
  const e = mk(...(blocks.length > 0 ? blocks : [build.p()]));
  e.tiptap.commands.setTextSelection(blocks.length > 0 ? 2 : 1);
  await e.clipboard.paste({ html, text: "plain" });
  return lines(e);
}

describe("words of a rich paste", () => {
  it.each([
    [
      "a copy from the middle of a paragraph",
      "<span>end.</span></p><p>Second</p><p>Third</p>",
      ["end.", "Second", "Third"],
    ],
    ["words before a list", "text first<ul><li>item</li></ul>", ["text first", "item"]],
    [
      "a styled start",
      "<meta><span style='color:red'>Intro</span><p>one</p><p>two</p>",
      ["Intro", "one", "two"],
    ],
    ["a header", "<header>head</header><p>b</p>", ["head", "b"]],
    ["a menu", "<nav>menu</nav><p>b</p><p>c</p>", ["menu", "b", "c"]],
    [
      "sections",
      "<div><header>Head</header><nav>nav</nav><footer>foot</footer></div>",
      ["Head", "nav", "foot"],
    ],
    ["field sets", "<fieldset>f1</fieldset><fieldset>f2</fieldset>", ["f1", "f2"]],
    ["a centered line", "<center>mid</center>next", ["mid", "next"]],
    ["an aside", "<main>main</main><aside>side</aside>", ["main", "side"]],
    ["a form", "<form><p>words</p><input value='x'></form>", ["words"]],
    ["words after a wrapper", "<div><p>a</p>tail</div>next", ["a", "tail", "next"]],
    ["bold around blocks", "lead<b><p>one</p><p>two</p></b>", ["lead", "one", "two"]],
    ["one break between blocks", "<div>a</div><br><div>b</div>", ["a", "", "b"]],
    ["an empty line", "<p>a</p><p><br></p><div><br></div><p>b</p>", ["a", "", "", "b"]],
    ["terms", "<dl><dt>term</dt><dd>meaning</dd></dl>", ["term", "meaning"]],
  ])("EC-PST-35 %s keeps every word on its own line", async (_name, html, expected) => {
    expect(await pasted(html)).toEqual(expected);
  });

  it("EC-PST-35 the first words still join the line of the caret", async () => {
    const out = await pasted("<span>start</span><p>end</p>", build.p(T("at")));
    expect(out).toEqual(["astart", "endt"]);
  });

  it("EC-PST-35 no word is lost or glued, whatever the markup", async () => {
    const inline = fc.constantFrom("span", "b", "em", "a", "font", "label", "small", "u");
    const block = fc.constantFrom(
      ..."div p section header footer nav aside main article form fieldset center address blockquote h2 dl dd".split(
        " ",
      ),
    );
    let n = 0;
    const word = fc.constant(null).map(() => `w${n++}w`);
    const { node } = fc.letrec<{ node: string }>((tie) => ({
      node: fc.oneof(
        { depthSize: "small", withCrossShrink: true },
        word,
        fc.tuple(inline, word).map(([t, w]) => `<${t}>${w}</${t}>`),
        fc.constant("<br>"),
        fc
          .tuple(block, fc.array(tie("node"), { minLength: 1, maxLength: 3 }))
          .map(([t, c]) => `<${t}>${c.join("")}</${t}>`),
        fc
          .array(word, { minLength: 1, maxLength: 3 })
          .map((w) => `<ul>${w.map((x) => `<li>${x}</li>`).join("")}</ul>`),
        fc
          .tuple(word, word)
          .map(
            ([a, b]) =>
              `<table><tr><td><header>${a}</header><footer>${b}</footer></td></tr></table>`,
          ),
        fc
          .tuple(inline, fc.array(tie("node"), { minLength: 1, maxLength: 2 }))
          .map(([t, c]) => `<${t}>${c.join("")}</${t}>`),
      ),
    }));
    await fc.assert(
      fc.asyncProperty(fc.array(node, { minLength: 1, maxLength: 4 }), async (parts) => {
        const html = parts.join("");
        const wanted = html.match(/w\d+w/g) ?? [];
        const dom = new DOMParser().parseFromString(html, "text/html").body;
        const e = mk(build.p());
        e.tiptap.commands.setTextSelection(1);
        await e.clipboard.paste({ html });
        expect((lines(e).join(" ").match(/w\d+w/g) ?? []).sort()).toEqual([...wanted].sort());
        // Two blocks beside each other never share a line.
        for (const el of dom.querySelectorAll(
          "div,p,section,header,footer,nav,aside,main,li,center",
        )) {
          const next = el.nextSibling;
          const last = /w\d+w$/.exec(el.textContent ?? "")?.[0];
          const first = /^w\d+w/.exec(next?.textContent ?? "")?.[0];
          if (last && first)
            expect(lines(e).some((l) => l.includes(last) && l.includes(first))).toBe(false);
        }
        e.destroy();
        open.splice(0);
        document.body.replaceChildren();
      }),
      { numRuns: 300 },
    );
  }, 60_000);

  it("EC-PST-36 a line of a pasted Markdown paragraph is a line, not a raw newline", async () => {
    const e = mk(build.p());
    e.tiptap.commands.setTextSelection(1);
    await e.clipboard.paste({ text: "# Title\n\n- one\n- two\n\nfirst line\nsecond **line**" });
    expect(lines(e)).toEqual(["Title", "one", "two", "first line⏎second line"]);
    expect(e.getHTML()).not.toContain("line\nsecond");
  });

  it("EC-PST-36 names with underscores, years and sums are not Markdown", async () => {
    const e = mk(build.p());
    e.tiptap.commands.setTextSelection(1);
    const text =
      "2 * 3 * 4 = 24\nuse __init__ and a_b_c\n#hashtag\n-5 degrees\n1997. A good year\n+1 agreed";
    await e.clipboard.paste({ text });
    expect(lines(e)).toEqual([text.replaceAll("\n", "⏎")]);
  });
});
