/** Writing systems a word can be in. The ones of Japanese and Chinese stand together in one sentence. */
const SCRIPTS: readonly (readonly [name: string, letters: RegExp])[] = [
  ["latin", /\p{Script=Latin}/gu],
  ["arabic", /\p{Script=Arabic}/gu],
  ["hebrew", /\p{Script=Hebrew}/gu],
  ["cyrillic", /\p{Script=Cyrillic}/gu],
  ["greek", /\p{Script=Greek}/gu],
  ["han", /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ["hangul", /\p{Script=Hangul}/gu],
  ["devanagari", /\p{Script=Devanagari}/gu],
  ["bengali", /\p{Script=Bengali}/gu],
  ["tamil", /\p{Script=Tamil}/gu],
  ["thai", /\p{Script=Thai}/gu],
]; // module-state-ok: immutable list

/** How many letters of each script, the one with the most first. */
const scriptsOf = (text: string): readonly (readonly [name: string, count: number])[] =>
  SCRIPTS.map(([name, letters]) => [name, text.match(letters)?.length ?? 0] as const)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1]);

/**
 * Does `text` go on in the writing of `before`? Small models drift into another language in the middle of an Arabic
 * sentence. A name or a term in Latin letters is fine; a sentence of it is not, and neither is a third script.
 */
export function sameScript(text: string, before: string): boolean {
  const known = scriptsOf(before);
  const main = known[0]?.[0];
  const said = scriptsOf(text);
  if (!main || said.length === 0) return true;
  // In the middle of a foreign word or right after one: more of it may follow.
  const last = scriptsOf(/\S+\s*$/.exec(before)?.[0] ?? "")[0]?.[0];
  const welcome = new Set(["latin", main, ...known.map(([name]) => name)]);
  if (said.some(([name]) => !welcome.has(name))) return false;
  return said[0]?.[0] === main || said[0]?.[0] === last;
}
