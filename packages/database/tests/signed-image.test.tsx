// @vitest-environment jsdom
import { createEditor, type SatrainEditor } from "@satrain/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type DatabaseUI, DatabaseUIContext } from "../src/ui/context.tsx";
import { FileThumb } from "../src/ui/file-thumb.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const URL_ = "https://bucket.test/a.png";
let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => act(async () => root.unmount()));

const draw = (editor: SatrainEditor): Promise<void> =>
  act(async () =>
    root.render(
      // as-ok: a picture asks its database for the editor only
      <DatabaseUIContext value={{ editor } as unknown as DatabaseUI}>
        {[1, 2].map((i) => (
          <FileThumb key={i} file={{ url: URL_, name: "a.png", mime: "image/png" }} />
        ))}
      </DatabaseUIContext>,
    ),
  );
const shown = (): (string | null)[] =>
  [...host.querySelectorAll("img")].map((img) => img.getAttribute("src"));

it("EC-MED-55 the pictures of rows in a private store have their signed address, asked for once", async () => {
  const answer: { give?: (url: string) => void } = {};
  const resolveUrl = vi.fn(
    () => new Promise<string>((done) => Object.assign(answer, { give: done })),
  );
  const sign = async () => ({ url: "x", publicUrl: "x" });
  await draw(createEditor({ preset: "blocks", uploader: { sign, resolveUrl } }));
  await vi.waitFor(() => expect(answer.give).toBeDefined());
  expect(shown()).toEqual([null, null]); // the store is never asked for the bare address
  await act(async () => answer.give?.(`${URL_}?sig=1`));
  await vi.waitFor(() => expect(shown()).toEqual([`${URL_}?sig=1`, `${URL_}?sig=1`]));
  expect(resolveUrl).toHaveBeenCalledTimes(1);
});

it("a public picture is there at once", async () => {
  await draw(createEditor({ preset: "blocks" }));
  expect(shown()).toEqual([URL_, URL_]);
});
