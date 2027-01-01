/**
 * The letter of a shortcut: what the key types, or where the keyboard types another script, the Latin letter of the same
 * key (Ctrl+Z on an Arabic keyboard reports `ئ`, EC-INP-22).
 */
export function letterKey(e: { readonly key: string; readonly code: string }): string {
  const key = e.key.toLowerCase();
  if (/^[a-z]$/.test(key)) return key;
  return /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase() ?? key;
}
