const pad = (n: number): string => String(n).padStart(2, "0");

/** The calendar date of `d` in the viewer's zone as `YYYY-MM-DD` (a date-only value carries no time zone). */
export const localDate = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Is `value` a real calendar date (`2024-02-30` is not) in a plausible range (EC-DAT-04)? */
export function isValidDate(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const [y = 0, month = 0, day = 0] = value.split("-").map(Number);
  // A day that is not there rolls over into the next month.
  return new Date(Date.UTC(y, month - 1, day)).toISOString().startsWith(value);
}

/** Is `value` a valid all-day date or an ISO datetime with an explicit offset? */
export function isValidDateValue(value: string): boolean {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return isValidDate(value);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    return false;
  return isValidDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value));
}

/**
 * Format a stored value for display in `locale` (`calendar` selects e.g. `islamic-umalqura`); `null` = invalid.
 * @example
 * ```tsx
 * import { formatDateValue } from "@satrain/core";
 *
 * formatDateValue("2026-12-23", false, { locale: "en" });
 * ```
 */
export function formatDateValue(
  value: string,
  hasTime: boolean,
  options: {
    readonly locale: string;
    readonly calendar?: string | null;
    readonly timeZone?: string;
  },
): string | null {
  if (!isValidDateValue(value)) return null;
  // A date-only value is a calendar date: format it at noon UTC in UTC so no zone can move it to a neighbor day.
  const wholeDay = value.length === 10;
  try {
    return new Intl.DateTimeFormat(options.locale, {
      // The month as a word in every language: Arabic's own medium date is only digits (25/12/2026).
      day: "numeric",
      month: "short",
      year: "numeric",
      calendar: options.calendar || undefined,
      timeZone: wholeDay ? "UTC" : options.timeZone,
      ...(hasTime && !wholeDay ? { hour: "numeric", minute: "2-digit" } : {}),
    }).format(new Date(wholeDay ? `${value}T12:00:00Z` : value));
  } catch {
    return null;
  }
}
