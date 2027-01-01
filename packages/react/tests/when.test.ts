import { createEditor, type SatrainEditor } from "@satrain/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isoOf, when, whenInList } from "../src/i18n/when.ts";

describe("EC-VER-08 · the moment of a version in a list", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());
  const say = (now: string, at: string, locale = "en"): string => {
    vi.setSystemTime(new Date(now));
    const editor = { locale } as SatrainEditor; // as-ok: only the language is read
    // Some platforms put a narrow space before AM and PM.
    return whenInList(editor, new Date(at).getTime()).replace(/[\u00a0\u202f]/g, " ");
  };

  it("today and yesterday by their names, then the day, then the year", () => {
    const now = "2026-03-10T09:00:00";
    expect(say(now, "2026-03-10T04:38:00")).toBe("Today, 4:38 AM");
    expect(say(now, "2026-03-09T23:59:00")).toBe("Yesterday, 11:59 PM");
    expect(say(now, "2026-03-08T06:03:00")).toBe("Mar 8, 6:03 AM");
    expect(say(now, "2025-03-10T06:03:00")).toBe("Mar 10, 2025, 6:03 AM");
  });

  it("counts days, not hours", () => {
    expect(say("2026-03-10T00:05:00", "2026-03-09T23:55:00")).toBe("Yesterday, 11:55 PM");
    expect(say("2026-03-10T23:55:00", "2026-03-10T00:05:00")).toBe("Today, 12:05 AM");
  });

  it("in Arabic, with Western digits", () => {
    const now = "2026-03-10T09:00:00";
    expect(say(now, "2026-03-10T04:38:00", "ar")).toBe("اليوم، 4:38 ص");
    expect(say(now, "2026-03-09T16:38:00", "ar")).toBe("أمس، 4:38 م");
  });

  it("a real editor hands over its language", () => {
    vi.setSystemTime(new Date("2026-03-10T09:00:00"));
    const editor = createEditor({ locale: "ar" });
    expect(whenInList(editor, Date.now())).toMatch(/^اليوم/);
    editor.destroy();
  });
});

describe("EC-SEC-22 · a moment that no calendar has, in a comment or a version somebody else wrote", () => {
  it("is shown as nothing, and the list goes on", () => {
    const editor = { locale: "en" } as SatrainEditor; // as-ok: only the language is read
    for (const at of [Number.NaN, 1e300, -1e300]) {
      expect(when(editor, at)).toBe("");
      expect(when(editor, at, true)).toBe("");
      expect(whenInList(editor, at)).toBe("");
      expect(isoOf(at)).toBeUndefined();
    }
    expect(isoOf(0)).toBe("1970-01-01T00:00:00.000Z");
  });
});
