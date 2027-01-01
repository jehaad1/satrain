// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createRepairs } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  type SatrainEditor,
} from "../src/index.ts";

const GITHUB = `<ul class="contains-task-list">
<li class="task-list-item"><input type="checkbox" class="task-list-item-checkbox" disabled="" checked=""> Tests written
<ul class="contains-task-list">
<li class="task-list-item"><input type="checkbox" disabled=""> Deeper</li>
</ul></li>
<li class="task-list-item"><p><input type="checkbox" disabled=""> With <strong>weight</strong></p><div class="highlight"><pre><code>x = 1</code></pre></div></li>
<li>No box</li>
</ul>`;

/** Kinds, ticks and words. */
const shape = (node: JSONObject): string => {
  if (node["type"] === "text") return String(node["text"]).trim();
  const inner = ((node["content"] ?? []) as JSONObject[]).map(shape).join("");
  const attrs = (node["attrs"] ?? {}) as JSONObject;
  const tick = node["type"] === "taskItem" ? (attrs["checked"] === true ? "✓" : "☐") : "";
  return `${node["type"]}${tick}⟨${inner}⟩`;
};
const EXPECTED =
  "taskList⟨taskItem✓⟨paragraph⟨Tests written⟩taskList⟨taskItem☐⟨paragraph⟨Deeper⟩⟩⟩⟩" +
  "taskItem☐⟨paragraph⟨Withweight⟩codeBlock⟨x = 1⟩⟩⟩bulletList⟨listItem⟨paragraph⟨No box⟩⟩⟩";

const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  vi.useRealTimers();
});

it("EC-PST-34 a task list copied from GitHub keeps its boxes and ticks", () => {
  const el = document.createElement("div");
  document.body.append(el);
  const editor = createEditor({ preset: "blocks", content: build.doc(build.p()) });
  open.push(editor);
  editor.mount(el);
  editor.clipboard.paste({ html: GITHUB });
  expect(shape(editor.getJSON())).toContain(EXPECTED);
});

it("EC-PST-34 the same list loaded as HTML is the same, and the HTML of this editor stays as it is", () => {
  const engine = createContentEngine({ preset: "blocks", document });
  const { json } = engine.load(GITHUB, "html");
  expect(shape(json)).toBe(`doc⟨${EXPECTED}⟩`);
  const again = engine.load(engine.toHTML(json), "html").json;
  expect(shape(again)).toBe(shape(json));
});

it("EC-PST-34 a numbered list keeps its numbers, and a box between words is not a task", () => {
  const engine = createContentEngine({ preset: "blocks", document });
  const numbered = engine.load(
    '<ol><li><input type="checkbox" checked> a</li><li>b</li></ol>',
    "html",
  );
  expect(shape(numbered.json)).toBe(
    "doc⟨orderedList⟨listItem⟨paragraph⟨[x] a⟩⟩listItem⟨paragraph⟨b⟩⟩⟩⟩",
  );
  const between = engine.load('<ul><li>a <input type="checkbox"> b</li></ul>', "html");
  expect(shape(between.json)).toContain("bulletList⟨listItem");
});

it("EC-SYN-84 a repair that throws while nobody waits for it is told, and the others are made", () => {
  vi.useFakeTimers();
  const onError = vi.fn();
  const repairs = createRepairs({ turn: () => 0, onError });
  const el = document.createElement("div");
  document.body.append(el);
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("words"))),
  });
  open.push(editor);
  editor.mount(el);
  const made = vi.fn();
  repairs.owe(() => {
    throw new Error("broken");
  });
  repairs.owe(made);
  repairs.after(editor.tiptap);
  vi.advanceTimersByTime(1000);
  expect(made).toHaveBeenCalledOnce();
  expect(onError).toHaveBeenCalledExactlyOnceWith(new Error("broken"));
  repairs.destroy();
});
