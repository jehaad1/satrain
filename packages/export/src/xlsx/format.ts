/** Number formats of a sheet: a number as the person who made the sheet sees it. */

/** Built-in formats that are numbers (ECMA-376 §18.8.30); dates are in `dates.ts`. */
// module-state-ok: immutable lookup, never mutated
export const BUILTIN_NUMBERS: ReadonlyMap<number, string> = new Map([
  [1, "0"],
  [2, "0.00"],
  [3, "#,##0"],
  [4, "#,##0.00"],
  [9, "0%"],
  [10, "0.00%"],
  [37, "#,##0 ;(#,##0)"],
  [38, "#,##0 ;(#,##0)"],
  [39, "#,##0.00;(#,##0.00)"],
  [40, "#,##0.00;(#,##0.00)"],
  [41, "#,##0"],
  [42, '"$"#,##0'],
  [43, "#,##0.00"],
  [44, '"$"#,##0.00'],
]);

/** What a sheet keeps of a number: 15 digits. */
const plain = (n: number): string => String(Number(n.toPrecision(15)));

type Part = { readonly digits: string } | { readonly words: string };

/** A section of a format as digits and what is written around them. */
function parts(section: string): Part[] {
  const out: Part[] = [];
  // Quoted words, an escaped sign, a currency, a color or condition, a gap, a filler, digits, any other sign.
  const token =
    /"([^"]*)"|\\(.)|\[\$([^\]-]*)(?:-[^\]]*)?\]|\[[^\]]*\]|_.|\*.|([#0?][#0?,.]*)|(.)/gsu;
  for (const [, quoted, escaped, currency, digits, other] of section.matchAll(token)) {
    if (digits !== undefined) out.push({ digits });
    else out.push({ words: quoted ?? escaped ?? currency ?? other ?? "" });
  }
  return out;
}

/** Sections are divided by `;`, but not inside quotes. */
const sections = (code: string): string[] =>
  code.match(/(?:"[^"]*"|\\.|[^;])+|(?<=;)(?=;|$)/gsu) ?? [];

/** Longer than any format a sheet lets a person write (255 characters). */
export const LONGEST = 1000;

function rounded(n: number, decimals: number): string {
  const text = plain(n);
  // Shifting the decimal point in the text rounds as a person does: 1.005 is 1.01.
  return text.includes("e")
    ? n.toFixed(decimals)
    : Number(`${Math.round(Number(`${text}e${decimals}`))}e-${decimals}`).toFixed(decimals);
}

function digitsOf(n: number, pattern: string): string {
  const scale = /,+$/.exec(pattern)?.[0].length ?? 0;
  const [whole = "", part = ""] = pattern.slice(0, pattern.length - scale).split(".");
  const decimals = part.replaceAll(",", "");
  const [int = "0", frac = ""] = rounded(n / 1000 ** scale, Math.min(decimals.length, 20)).split(
    ".",
  );
  const least = decimals.lastIndexOf("0") + 1;
  let end = frac.length;
  while (end > least && frac[end - 1] === "0") end--;
  const filled = int.padStart(whole.replace(/[^0]/g, "").length, "0");
  const grouped = whole.includes(",") ? filled.replace(/\B(?=(\d{3})+$)/g, ",") : filled;
  return end > 0 ? `${grouped}.${frac.slice(0, end)}` : grouped;
}

/**
 * The stored number `raw` in the format `code`: decimals, groups, percent and the words around them. A form that is
 * not known here (a fraction, a condition, digits in several groups) gives the plain number.
 */
export function showNumber(raw: string, code: string): string {
  const n = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(n)) return raw;
  if (code.length > LONGEST || code.lastIndexOf("[") > code.lastIndexOf("]")) return plain(n);
  const all = sections(code);
  const own = n < 0 ? all[1] : n === 0 ? all[2] : undefined;
  const section = own || all[0] || "";
  if (/general|[eE][+-]|\?\s*\/|\/\s*[?\d]|\[[<>=]/i.test(section.replace(/"[^"]*"/g, "")))
    return plain(n);
  const found = parts(section);
  if (found.filter((p) => "digits" in p).length !== 1) return plain(n);
  const percents = found.filter((p) => "words" in p && p.words === "%").length;
  const value = Math.abs(n) * 100 ** percents;
  const text = found.map((p) => ("digits" in p ? digitsOf(value, p.digits) : p.words)).join("");
  const minus = n < 0 && !own && /[1-9]/.test(text) ? "-" : "";
  return `${minus}${text.trim()}`;
}

/** A cell text as a stored number and its format, when a sheet shows exactly the same text for it. */
export function readNumber(text: string): { readonly value: string; readonly code: string } | null {
  const m = /^(-?)(0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(\.\d{1,10})?(%?)$/.exec(text);
  if (!m) return null;
  const [, minus = "", int = "", frac = "", percent = ""] = m;
  const digits = int.replaceAll(",", "");
  if (digits.length + frac.length > 16) return null;
  const n = Number(`${minus}${digits}${frac}${percent ? "e-2" : ""}`);
  const code =
    !int.includes(",") && !percent && !frac.endsWith("0")
      ? ""
      : `${int.includes(",") ? "#,##0" : "0"}${frac.replace(/\d/g, "0")}${percent}`;
  const value = String(n);
  const same = code === "" ? plain(n) : showNumber(value, code);
  return same === text ? { value, code } : null;
}
