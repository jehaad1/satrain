import { describe, expect, it } from "vitest";
import { createTitles } from "../src/view/titles.ts";

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

describe("EC-DBX-111 names of linked rows", () => {
  it("asks once for everything a moment needs, and again for what is shown when rows changed", async () => {
    const names: Record<string, string> = { a: "Spec", b: "Plan", c: "Notes" };
    const asked: string[] = [];
    let news = 0;
    const titles = createTitles(
      async (db, ids) => {
        asked.push(`${db}: ${ids.join(" ")}`);
        return Object.fromEntries(ids.flatMap((id) => (names[id] ? [[id, names[id]]] : [])));
      },
      () => news++,
    );
    titles.request("tasks", ["a", "b"]);
    const release = titles.request("tasks", ["b", "c"]);
    await settle();
    expect(asked).toEqual(["tasks: a b c"]);
    expect([titles.titleOf("tasks", "a"), news]).toEqual(["Spec", 1]);
    release();
    names["a"] = "The spec";
    names["b"] = "";
    delete names["b"];
    titles.refresh();
    expect(titles.titleOf("tasks", "a")).toBe("Spec"); // the old name until the new one is there
    await settle();
    expect(asked.at(-1)).toBe("tasks: a b");
    expect(titles.titleOf("tasks", "a")).toBe("The spec");
    expect(titles.titleOf("tasks", "b")).toBeNull();
    titles.refresh();
    await settle();
    expect(news).toBe(2); // nothing new, nothing drawn again
  });

  it("asks again after a question that failed, and lets no late answer replace a newer one", async () => {
    const answers: ((names: Record<string, string> | null) => void)[] = [];
    const titles = createTitles(
      () =>
        new Promise((done, fail) =>
          answers.push((names) => (names ? done(names) : fail(new Error("offline")))),
        ),
      () => undefined,
    );
    titles.request("t", ["a"]);
    await settle();
    answers[0]?.(null);
    await settle();
    titles.request("t", ["a"]);
    await settle();
    expect(answers).toHaveLength(2);
    titles.refresh();
    await settle();
    answers[2]?.({ a: "New" });
    await settle();
    answers[1]?.({ a: "Old" });
    await settle();
    expect(titles.titleOf("t", "a")).toBe("New");
    titles.remember("t", [{ id: "a", title: "Newest" }]);
    expect(titles.titleOf("t", "a")).toBe("Newest");
  });
});
