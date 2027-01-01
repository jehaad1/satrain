import { DAY, dayStart, isoDay } from "./calendar-math.ts";

/** Arabic and Persian digits as Latin ones. */
export const latin = (s: string): string =>
  s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String((d.codePointAt(0) ?? 0) & 15));

/** Words for days near today, in the languages the editor speaks. */
const NEAR: Readonly<Record<string, number>> = {
  today: 0,
  tomorrow: 1,
  yesterday: -1,
  اليوم: 0,
  غدا: 1,
  غدًا: 1,
  أمس: -1,
  امس: -1,
};

/** An ISO day when the parts name a real one (no 31 February). */
function day(year: number, month: number, date: number): string | null {
  const ms = Date.UTC(year, month - 1, date);
  const d = new Date(ms);
  if (Number.isNaN(ms) || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== date) return null;
  return isoDay(ms);
}

/** Does this locale write the day before the month? */
function dayFirst(locale: string): boolean {
  const parts = new Intl.DateTimeFormat(locale, { calendar: "gregory" }).formatToParts(0);
  return parts.findIndex((p) => p.type === "day") < parts.findIndex((p) => p.type === "month");
}

/** The month a word names ("Mar", "march", "مارس"), from the locale's own names and the English ones; 0 = none. */
function monthOf(word: string, locale: string): number {
  if (word.length < 3) return 0;
  const w = word.toLocaleLowerCase(locale);
  for (const lang of [locale, "en"]) {
    const fmt = new Intl.DateTimeFormat(lang, {
      month: "long",
      calendar: "gregory",
      timeZone: "UTC",
    });
    for (let m = 0; m < 12; m++) {
      if (
        fmt
          .format(Date.UTC(2026, m, 15))
          .toLocaleLowerCase(lang)
          .startsWith(w)
      )
        return m + 1;
    }
  }
  return 0;
}

/**
 * Read a day the way people type it: `2026-03-11`, `3/11/2026` or `11.3.` in the order of the locale, `11 Mar`,
 * `March 11 2026`, today, tomorrow, yesterday. A date without a year is in this year. `null` when it is none of them.
 *
 * @example
 * readDay("mar 11", { locale: "en", now: Date.UTC(2026, 2, 1) }) // "2026-03-11"
 */
export function readDay(
  text: string,
  { locale, now }: { readonly locale: string; readonly now: number },
): string | null {
  const s = latin(text.trim());
  if (s === "") return null;
  const near = NEAR[s.toLowerCase()];
  if (near !== undefined) return isoDay(dayStart(now) + near * DAY);
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (iso) return day(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const thisYear = new Date(now).getUTCFullYear();
  const year = (y: string | undefined): number =>
    y === undefined ? thisYear : y.length <= 2 ? 2000 + Number(y) : Number(y);
  const plain = /^(\d{1,2})[/.\u200f-]+(\d{1,2})(?:[/.\u200f-]+(\d{2}|\d{4}))?\.?$/.exec(s);
  if (plain) {
    const [a, b] = [Number(plain[1]), Number(plain[2])];
    const first = dayFirst(locale);
    return first ? day(year(plain[3]), b, a) : day(year(plain[3]), a, b);
  }
  const words = s.split(/[\s,\u060c.]+/).filter(Boolean);
  const named = words.map((w) => (/^\d+$/.test(w) ? 0 : monthOf(w, locale))).find((m) => m > 0);
  const numbers = words.filter((w) => /^\d+$/.test(w));
  const other = words.length - numbers.length;
  if (!named || other !== 1 || numbers.length === 0 || numbers.length > 2) return null;
  const y = numbers.find((n) => n.length === 4);
  const d = numbers.find((n) => n !== y);
  return d === undefined ? null : day(year(y), named, Number(d));
}

/**
 * Read a time of day: `17:30`, `5pm`, `5:30 PM`, `9`, `٥:٣٠ م`. Returns `HH:mm`, or `null` when it is no time.
 *
 * @example
 * readClock("5:30 pm") // "17:30"
 */
export function readClock(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a|p|ص|م)?\.?$/.exec(
    latin(text.trim())
      .toLowerCase()
      .replace(/\u202f/g, " "),
  );
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? 0);
  const half = m[3];
  if (half !== undefined) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.startsWith("p") || half === "م" ? 12 : 0);
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
