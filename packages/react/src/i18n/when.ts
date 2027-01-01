import type { SatrainEditor } from "@satrain/core";

/** The moment for a machine, or `undefined`: others write these numbers, and not every number is a date. */
export const isoOf = (at: number): string | undefined =>
  Number.isNaN(new Date(at).getTime()) ? undefined : new Date(at).toISOString();

/**
 * A moment as short as it can be and still say when: the time for today, the day for this year. `full`: all of it, for
 * what stands in a list of moments and for the title of a short one.
 */
export function when(editor: SatrainEditor, at: number, full = false): string {
  const day = new Date(at);
  if (!isoOf(at)) return "";
  const now = new Date();
  const today = day.toDateString() === now.toDateString();
  const thisYear = day.getFullYear() === now.getFullYear();
  const options: Intl.DateTimeFormatOptions = full
    ? { dateStyle: "medium", timeStyle: "short", hour12: true }
    : today
      ? { hour: "numeric", minute: "2-digit", hour12: true }
      : { month: "short", day: "numeric", ...(thisYear ? {} : { year: "numeric" }) };
  try {
    const format = new Intl.DateTimeFormat(editor.locale, { ...options, numberingSystem: "latn" });
    return format.format(at);
  } catch {
    return day.toISOString();
  }
}

/**
 * A moment in a list of moments: "Today, 4:38 AM", "Yesterday, 6:58 AM", "Dec 23, 6:03 AM". The words for the days come
 * from the platform, in the language of the editor.
 */
export function whenInList(editor: SatrainEditor, at: number): string {
  const moment = new Date(at);
  if (!isoOf(at)) return "";
  const now = new Date();
  // Noon to noon: a day with 23 or 25 hours is still one day.
  const noon = (d: Date): number => new Date(d).setHours(12, 0, 0, 0);
  const days = Math.round((noon(moment) - noon(now)) / 86_400_000);
  const { locale } = editor;
  const clock: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    numberingSystem: "latn",
  };
  try {
    if (days === 0 || days === -1) {
      const day = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
      const time = new Intl.DateTimeFormat(locale, clock).format(at);
      const comma = /^(ar|fa|ur)\b/.test(locale) ? "،" : ",";
      return `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)}${comma} ${time}`;
    }
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      ...(moment.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
      ...clock,
    }).format(at);
  } catch {
    return moment.toISOString();
  }
}
