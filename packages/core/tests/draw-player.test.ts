// @vitest-environment jsdom
import { expect, it } from "vitest";
import { drawAll } from "../src/io/draw-late.ts";

it("the player of a saved page names its button in the language of the page", async () => {
  for (const [lang, words] of [
    ["en", "Play"],
    ["ar", "تشغيل"],
  ] as const) {
    const page = document.createElement("div");
    page.lang = lang;
    const figure = document.createElement("figure");
    figure.className = "satrain-audio";
    const frame = document.createElement("div");
    frame.className = "satrain-media__frame";
    frame.append(document.createElement("audio"));
    figure.append(frame);
    page.append(figure);
    await drawAll(page);
    const button = page.querySelector(".satrain-player__toggle");
    expect(button?.getAttribute("aria-label")).toBe(words);
  }
});
