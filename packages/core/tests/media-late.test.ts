// @vitest-environment jsdom
// The rules for media that fails or needs signing stay on their way here (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { afterEach, expect, it, vi } from "vitest";
import { drive, type LoadState, mediaDriver } from "../src/features/media/loader.ts";

const DRIVER = "../src/features/media/driver.ts";
const SRC = "https://cdn.test/a.png";
afterEach(() => vi.doUnmock(DRIVER));

function follow(resolveUrl: ((src: string) => Promise<string>) | null) {
  const element = document.createElement("img");
  if (!resolveUrl) element.src = SRC;
  const states: LoadState[] = [];
  const onFailed = vi.fn();
  const loader = {
    resolveUrl,
    retryDelays: [0],
    cache: new Map(),
    asked: new Map(),
    onFailed,
    now: () => Date.now(),
  };
  const report = (state: LoadState): number => states.push(state);
  const driver = drive(loader, { element, kind: "image", report }, SRC, resolveUrl !== null);
  const fire = (type: string): boolean => element.dispatchEvent(new Event(type));
  return { element, states, onFailed, driver, fire };
}

it("EC-MED-18 without a line the picture is broken at once, and Retry asks for everything again", async () => {
  vi.doMock(DRIVER, () => {
    throw new Error("no line");
  });
  const { element, states, onFailed, driver, fire } = follow(null);
  expect(mediaDriver.peek()).toBeNull();
  fire("error");
  await vi.waitFor(() => expect(states).toEqual(["loading", "error"]));
  expect(onFailed).toHaveBeenCalledTimes(1);
  driver.retry();
  expect(states.at(-1)).toBe("loading");
  expect(element.getAttribute("src")).toBe(SRC);
  fire("load");
  expect(states.at(-1)).toBe("ready");
  driver.dispose();
});

it("EC-MED-18 EC-MED-19 a failure and an address to sign wait for the rules; a view that is gone does not", async () => {
  vi.resetModules();
  const signed = follow(async (src) => `${src}?signature=1`);
  const failed = follow(null);
  const gone = follow(null);
  failed.fire("error");
  gone.fire("error");
  gone.driver.dispose();
  await vi.waitFor(() => expect(signed.element.getAttribute("src")).toBe(`${SRC}?signature=1`));
  await vi.waitFor(() => expect(failed.element.getAttribute("src")).toBe(`${SRC}?satrain-retry=1`));
  expect(failed.states).toEqual(["loading", "retrying"]);
  failed.fire("load");
  expect(failed.states.at(-1)).toBe("ready");
  expect(gone.states).toEqual(["loading"]);
});
