import { describe, expect, it, vi } from "vitest";
import type { DatabaseAdapter } from "../src/adapter.ts";
import { createDatabaseHistory, memoryDatabaseAdapter } from "../src/index.ts";
import type { RowPage } from "../src/model.ts";
import { createSaves, NotSaved } from "../src/view/saves.ts";

/** A store with two rows that can be taken away and brought back. */
async function setup() {
  const memory = memoryDatabaseAdapter();
  const id = await memory.createDatabase?.({ name: "T", template: "blank" });
  if (!id) throw new Error("no database");
  const schema = memory.schema(id).getSnapshot();
  if (typeof schema === "string") throw new Error("no schema");
  const name = schema.fields[0]?.id ?? "";
  const a = await memory.createRow(id, { [name]: "A" });
  const b = await memory.createRow(id, { [name]: "B" });
  const line = { away: false };
  const guard =
    <A extends readonly unknown[], R>(fn: (...args: A) => Promise<R>) =>
    (...args: A): Promise<R> =>
      line.away ? Promise.reject(new Error("offline")) : fn(...args);
  const store: DatabaseAdapter = {
    ...memory,
    createRow: guard(memory.createRow),
    updateRow: guard(memory.updateRow),
    deleteRows: guard(memory.deleteRows),
    moveRow: guard(memory.moveRow),
    saveView: guard(memory.saveView),
  };
  const history = createDatabaseHistory(store, id);
  const saves = createSaves(store, history);
  const page = memory.rows(id, { limit: 50 });
  const stored = (): RowPage["rows"] => {
    const now = page.getSnapshot();
    return typeof now === "string" ? [] : now.rows;
  };
  const row = (rowId: string) => {
    const found = saves.rows(stored()).find((r) => r.id === rowId);
    if (!found) throw new Error("no row");
    return found;
  };
  const text = (rowId: string): unknown => row(rowId).values[name];
  const kept = (rowId: string): unknown => stored().find((r) => r.id === rowId)?.values[name];
  return { id, a, b, name, line, history, saves, stored, row, text, kept, view: schema.views[0] };
}

describe("EC-DBX-74 · a change the store refuses", () => {
  it("stays on the screen, is saved when tried again, and can be undone then", async () => {
    const s = await setup();
    s.line.away = true;
    await expect(s.saves.history.updateRow(s.row(s.a), { [s.name]: "new" })).rejects.toThrow(
      NotSaved,
    );
    expect(s.text(s.a)).toBe("new");
    expect(s.kept(s.a)).toBe("A");
    expect(s.saves.failed()).toBe(1);
    await s.saves.retry();
    expect(s.saves.failed()).toBe(1);
    s.line.away = false;
    await s.saves.retry();
    expect(s.saves.failed()).toBe(0);
    expect(s.kept(s.a)).toBe("new");
    await s.saves.history.undo();
    expect(s.text(s.a)).toBe("A");
  });

  it("is given up on request, and a newer value takes its place", async () => {
    const s = await setup();
    s.line.away = true;
    const update = (rowId: string, value: string): Promise<unknown> =>
      s.saves.history.updateRow(s.row(rowId), { [s.name]: value }).catch(() => undefined);
    await update(s.a, "one");
    await update(s.b, "other");
    s.saves.discard();
    expect(s.text(s.a)).toBe("A");
    expect(s.saves.failed()).toBe(0);
    await update(s.a, "one");
    s.line.away = false;
    await update(s.a, "two");
    expect(s.saves.failed()).toBe(0);
    expect(s.kept(s.a)).toBe("two");
  });

  it("shows a value while a slow store saves it, and the store's own word after", async () => {
    vi.useFakeTimers();
    const s = await setup();
    const saving = s.saves.history.updateRow(s.row(s.a), { [s.name]: "new" });
    expect(s.text(s.a)).toBe("new");
    await saving;
    await s.saves.history.undo(); // at once: the old value is not covered by the new one
    expect(s.text(s.a)).toBe("A");
    vi.runAllTimers();
    expect(s.saves.rows(s.stored())).toBe(s.stored()); // nothing left to lay over the rows
    vi.useRealTimers();
  });

  it("several changes in one step are all taken back, and tried again as one", async () => {
    const s = await setup();
    let calls = 0;
    const both = (): Promise<void> =>
      s.saves.history.batch(async () => {
        await s.saves.history.updateRow(s.row(s.a), { [s.name]: "1" });
        calls++;
        if (calls === 1) throw new Error("the second one fails");
        await s.saves.history.updateRow(s.row(s.b), { [s.name]: "2" });
      });
    await expect(both()).rejects.toThrow(NotSaved);
    expect(s.kept(s.a)).toBe("A");
    expect(s.text(s.a)).toBe("1");
    expect(s.saves.failed()).toBe(1);
    await s.saves.retry();
    expect([s.kept(s.a), s.kept(s.b)]).toEqual(["1", "2"]);
    await s.saves.history.undo();
    expect([s.kept(s.a), s.kept(s.b)]).toEqual(["A", "B"]);
  });

  it("an undo that fails can be undone later", async () => {
    const s = await setup();
    await s.saves.history.updateRow(s.row(s.a), { [s.name]: "new" });
    s.line.away = true;
    await expect(s.saves.history.undo()).rejects.toThrow(NotSaved);
    s.line.away = false;
    await s.saves.retry();
    expect(s.kept(s.a)).toBe("A");
    await s.saves.history.redo();
    expect(s.kept(s.a)).toBe("new");
  });

  it("a view keeps its new look too", async () => {
    const s = await setup();
    if (!s.view) throw new Error("no view");
    s.saves.view(s.view);
    s.line.away = true;
    const wide = { ...s.view, name: "Wide" };
    await expect(s.saves.adapter.saveView(s.id, wide)).rejects.toThrow(NotSaved);
    expect(s.saves.view(s.view).name).toBe("Wide");
    s.saves.discard();
    expect(s.saves.view(s.view)).toBe(s.view);
  });

  it("a move and a deletion show at once, stay when refused and come back when given up", async () => {
    const s = await setup();
    const order = (): readonly string[] =>
      s.saves
        .rows(s.stored())
        .map((r) => r.id)
        .filter((id) => id === s.a || id === s.b);
    s.line.away = true;
    const move = s.saves.history.moveRow(s.row(s.b), { before: s.a }, { after: s.a });
    expect(order()).toEqual([s.b, s.a]);
    await expect(move).rejects.toThrow(NotSaved);
    const gone = s.saves.history.deleteRows([s.row(s.a)]);
    expect(order()).toEqual([s.b]);
    await expect(gone).rejects.toThrow(NotSaved);
    expect(s.saves.failed()).toBe(2);
    s.saves.discard();
    expect(order()).toEqual([s.a, s.b]);
    await s.saves
      .place(s.row(s.b), { [s.name]: "up" }, { before: s.a }, { after: s.a })
      .catch(() => undefined);
    expect([order(), s.text(s.b)]).toEqual([[s.b, s.a], "up"]);
    s.line.away = false;
    await s.saves.retry();
    expect(s.stored().findIndex((r) => r.id === s.b)).toBe(s.stored().length - 2);
    await s.saves.history.undo(); // the value and the place are one step
    expect([order(), s.text(s.b)]).toEqual([[s.a, s.b], "B"]);
  });
});

describe("EC-DBX-118 · undo while a change is still being saved", () => {
  /** A store that answers when it is told to. */
  async function slow() {
    const s = await setup();
    const waiting: (() => void)[] = [];
    const memory = memoryDatabaseAdapter();
    const id = (await memory.createDatabase?.({ name: "T", template: "blank" })) ?? "";
    const late =
      <A extends readonly unknown[], R>(fn: (...args: A) => Promise<R>) =>
      async (...args: A): Promise<R> => {
        const answer = await fn(...args); // it is on the screen, and not answered
        await new Promise<void>((done) => waiting.push(done));
        return answer;
      };
    const history = createDatabaseHistory(
      { ...memory, createRow: late(memory.createRow), deleteRows: late(memory.deleteRows) },
      id,
    );
    const page = memory.rows(id, { limit: 50 });
    const count = (): number => {
      const now = page.getSnapshot();
      return typeof now === "string" ? 0 : now.rows.length;
    };
    const answerAll = async (): Promise<void> => {
      for (let i = 0; i < 20; i++) {
        await new Promise((done) => setTimeout(done));
        waiting.splice(0).forEach((done) => {
          done();
        });
      }
    };
    return { ...s, history, count, answerAll };
  }

  it("takes back that change, and not the one before it", async () => {
    const s = await slow();
    const before = s.count();
    const first = s.history.createRow({});
    await s.answerAll();
    await first;
    const many = s.history.batch(async () => {
      for (let i = 0; i < 3; i++) await s.history.createRow({});
    });
    const undone = s.history.undo();
    await s.answerAll();
    await many;
    expect(await undone).toBe(true);
    expect(s.count()).toBe(before + 1);
  });

  it("pressed twice in a row takes back two changes, the latest first", async () => {
    const s = await slow();
    const before = s.count();
    const made = [s.history.createRow({}), s.history.createRow({})];
    const undone = [s.history.undo(), s.history.undo()];
    await s.answerAll();
    await Promise.all(made);
    expect(await Promise.all(undone)).toEqual([true, true]);
    expect(s.count()).toBe(before);
    expect(s.history.canUndo.getSnapshot()).toBe(false);
  });

  it("an edit made while undo is on its way ends what could be done again", async () => {
    const s = await slow();
    const first = s.history.createRow({});
    await s.answerAll();
    await first;
    const undone = s.history.undo();
    await new Promise((done) => setTimeout(done));
    const next = s.history.createRow({});
    await s.answerAll();
    await Promise.all([undone, next]);
    expect(s.history.canRedo.getSnapshot()).toBe(false);
  });
});
