// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AggregateFn, Row } from "../src/model.ts";
import { TableFooter } from "../src/ui/table/footer.tsx";
import type { Column } from "../src/ui/table/layout.ts";
import type { ValueContext } from "../src/values.ts";
import { CTX, FIELDS, rows } from "./fixtures.ts";

const ui = vi.hoisted(() => ({ ctx: {} as unknown }));
vi.mock("../src/ui/context.tsx", () => ({
  useDatabaseUI: () => ({ t: (key: string) => key, ctx: ui.ctx, can: () => true }),
}));

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  ui.ctx = CTX;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const columns: readonly Column[] = FIELDS.filter((f) => f.id === "n").map((field) => ({
  field,
  width: 100,
  offset: 0,
  frozen: false,
}));
const SUM: Readonly<Record<string, AggregateFn>> = { n: "sum" };

/** Rows that say how often their values were read. */
function counted(numbers: readonly number[]): { list: readonly Row[]; reads: () => number } {
  let reads = 0;
  const list = rows(numbers.map((n) => ({ n }))).map((row) => ({
    ...row,
    get values() {
      reads++;
      return row.values;
    },
  }));
  return { list, reads: () => reads };
}

const draw = (
  list: readonly Row[],
  summary: Readonly<Record<string, AggregateFn>> = SUM,
): Promise<void> =>
  act(async () =>
    root.render(
      <TableFooter
        columns={columns}
        rows={list}
        summary={summary}
        partial={false}
        onOpen={() => undefined}
        rowIndex={9}
      />,
    ),
  );
const shown = (): string | null | undefined =>
  host.querySelector(".satrain-db-sum__value")?.textContent;

it("EC-DBX-133 a table that is drawn again, as on every step of a scroll, does not read its rows again for the sums", async () => {
  const { list, reads } = counted([1, 2, 3]);
  await draw(list);
  expect(shown()).toBe("6");
  const once = reads();
  expect(once).toBeGreaterThan(0);
  for (let i = 0; i < 5; i++) await draw(list);
  expect(reads()).toBe(once);
});

it("EC-DBX-133 a sum follows an edit, another summary and the language", async () => {
  await draw(rows([{ n: 1 }, { n: 2 }]));
  expect(shown()).toBe("3");
  const edited = rows([{ n: 1000 }, { n: 500 }]);
  await draw(edited);
  expect(shown()).toBe("1,500");
  await draw(edited, { n: "max" });
  expect(shown()).toBe("1,000");
  const german: ValueContext = { ...CTX, locale: "de" };
  ui.ctx = german;
  await draw(edited, { n: "max" });
  expect(shown()).toBe("1.000");
});
