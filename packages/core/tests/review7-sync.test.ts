// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { createRepairs } from "../src/engine.ts";
import { build, createEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const mention = { type: "mention", attrs: { targetId: "2", label: "منى", kind: "user" } };
const formula = { type: "mathInline", attrs: { latex: "x" } };

it.each(["literal and formula", "two mentions"])(
  "EC-SYN-79 code keeps both copies of %s",
  async (kind) => {
    const triple = kind === "two mentions";
    const { editors, down } = await room(build.doc(build.p(build.text("ab"))), triple ? 3 : 2);
    const [ada, bob, cy] = editors;
    const first = ada?.blocks.list()[0];
    if (!ada || !bob || !first) throw new Error("Missing editor or first block");
    for (const i of editors.keys()) down.add(i);
    ada.blocks.turnInto(first.id, "codeBlock");
    ada.tiptap.view.dispatch(ada.tiptap.state.tr.insertText("!", 3));
    ada.tiptap.view.dispatch(ada.tiptap.state.tr.insertText("^", 1));
    bob.selection.set(2);
    bob.tiptap.view.dispatch(bob.tiptap.state.tr.insertText(triple ? "Q" : "x"));
    bob.tiptap.commands.insertContent(triple ? mention : formula);
    if (cy) {
      bob.tiptap.commands.insertContent(mention);
      cy.selection.set(2);
      cy.tiptap.view.dispatch(cy.tiptap.state.tr.insertText("Z"));
      cy.tiptap.commands.insertContent(formula);
    }
    const written = triple ? "Q@منى@منى" : "xx";
    expect(bob.getText()).toContain(written);
    for (const i of editors.keys()) {
      down.delete(i);
      await pass(180);
    }
    for (const e of editors) {
      expect(e.sync?.pending.getSnapshot()).toBe(0);
      expect(e.getJSON()).toEqual(ada.getJSON());
    }
    if (cy) expect(ada.getText()).toContain("Zx");
    expect(ada.getText()).toContain(written);
  },
);

it("EC-COL-07 a failed turn calculation is reported and later repairs still run", () => {
  const e = createEditor({ preset: "blocks", content: build.doc(build.p(build.text("a"))) });
  const el = document.createElement("div");
  document.body.append(el);
  const err = new Error("No turn yet");
  const onError = vi.fn();
  const turn = vi
    .fn(() => 0)
    .mockImplementationOnce(() => {
      throw err;
    });
  const r = createRepairs({ turn, onError });
  try {
    e.mount(el);
    const later = vi.fn();
    r.owe(() => undefined);
    r.after(e.tiptap);
    expect.soft(() => vi.advanceTimersByTime(1000)).not.toThrow();
    r.owe(later);
    r.after(e.tiptap);
    vi.advanceTimersByTime(1000);
    expect.soft(onError).toHaveBeenCalledWith(err);
    expect(later).toHaveBeenCalledOnce();
  } finally {
    r.destroy();
    e.destroy();
    el.remove();
  }
});
