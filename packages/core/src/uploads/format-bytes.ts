/**
 * `1.2 MB` in the given locale (EC-MED-25).
 * @example
 * ```tsx
 * import { formatBytes } from "@satrain/core";
 *
 * formatBytes(1_500_000, "en");
 * ```
 */
export function formatBytes(bytes: number, locale: string): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: units[i] ?? "byte",
    unitDisplay: i === 0 ? "long" : "short", // the short form of a byte has no plural: "7 byte"
    maximumFractionDigits: value < 10 && i > 0 ? 1 : 0,
  }).format(value);
}
