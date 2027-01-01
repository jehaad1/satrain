// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";

it("EC-CMT-38 a moved paragraph keeps the space for its comment sign", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(
      build.node("paragraph", { dir: "rtl" }, build.text("أهلا")),
      build.p(build.text("Next")),
    ),
  });
  try {
    editor.mount(host);
    const [line, next] = editor.blocks.list();
    if (!line || !next) throw new Error("Missing paragraph");
    editor.flags.set("commented", [line.id]);
    const paragraph = () => host.querySelector(`p[data-id="${line.id}"]`);
    expect(paragraph()?.getAttribute("dir")).toBe("rtl");
    expect(paragraph()?.hasAttribute("data-flag-commented")).toBe(true);
    expect(editor.blocks.move(line.id, { after: next.id })).toBe(true);
    expect(editor.flags.get("commented")).toEqual([line.id]);
    expect(paragraph()?.textContent).toBe("أهلا");
    expect(paragraph()?.hasAttribute("data-flag-commented")).toBe(true);
  } finally {
    editor.destroy();
    host.remove();
  }
});
