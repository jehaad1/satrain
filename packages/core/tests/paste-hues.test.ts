import { expect, it } from "vitest";
import { rgbOf, tokenOf } from "../src/paste/clean/text-style.ts";

it("EC-MRK-06 · the colors of other apps land on the color a person would name", () => {
  const named: Readonly<Record<string, string>> = {
    // Tailwind and the web
    "#ef4444": "red",
    "#f97316": "orange",
    "#eab308": "yellow",
    "#22c55e": "green",
    "#14b8a6": "teal",
    "#0ea5e9": "sky",
    "#3b82f6": "blue",
    "#4f46e5": "indigo",
    "#a855f7": "purple",
    "#d946ef": "magenta",
    "#ec4899": "pink",
    "#64748b": "gray",
    // Word, Google Docs and the names of CSS
    "#008080": "teal",
    "#00ffff": "sky",
    "#0000ff": "blue",
    "#000080": "blue",
    "#4a86e8": "blue",
    "#1155cc": "blue",
    "#ff00ff": "magenta",
    "#800080": "purple",
    "#4b0082": "purple",
    "#38761d": "green",
  };
  const found = Object.fromEntries(
    Object.keys(named).map((hex) => [hex, tokenOf(rgbOf(hex) ?? [0, 0, 0])]),
  );
  expect(found).toEqual(named);
});
