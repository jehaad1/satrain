import type { LocaleDefinition } from "@satrain/core";

/** A language of the package, for a picker. */
export interface LocaleInfo {
  /** The tag: the name of its entry, and what {@link loadLocale} takes. */
  readonly id: string;
  /** Its name in its own words, as a picker shows it. */
  readonly name: string;
  /** Its name in English, for search in a picker. */
  readonly english: string;
  readonly dir: LocaleDefinition["dir"];
}

/**
 * Every language there is, sorted by tag after English and Arabic. Nothing of the languages themselves is loaded.
 *
 * @example
 * ```tsx
 * import { LOCALE_LIST } from "@satrain/locales";
 *
 * <select>
 *   {LOCALE_LIST.map(({ id, name }) => (
 *     <option key={id} value={id} lang={id}>{name}</option>
 *   ))}
 * </select>;
 * ```
 * @since 0.1.0
 */
export const LOCALE_LIST: readonly LocaleInfo[] = [
  { id: "en", name: "English", english: "English", dir: "ltr" },
  { id: "ar", name: "العربية", english: "Arabic", dir: "rtl" },
  { id: "bg", name: "Български", english: "Bulgarian", dir: "ltr" },
  { id: "bn", name: "বাংলা", english: "Bangla", dir: "ltr" },
  { id: "ca", name: "Català", english: "Catalan", dir: "ltr" },
  { id: "cs", name: "Čeština", english: "Czech", dir: "ltr" },
  { id: "da", name: "Dansk", english: "Danish", dir: "ltr" },
  { id: "de", name: "Deutsch", english: "German", dir: "ltr" },
  { id: "el", name: "Ελληνικά", english: "Greek", dir: "ltr" },
  { id: "es", name: "Español", english: "Spanish", dir: "ltr" },
  { id: "fa", name: "فارسی", english: "Persian", dir: "rtl" },
  { id: "fi", name: "Suomi", english: "Finnish", dir: "ltr" },
  { id: "fr", name: "Français", english: "French", dir: "ltr" },
  { id: "he", name: "עברית", english: "Hebrew", dir: "rtl" },
  { id: "hi", name: "हिन्दी", english: "Hindi", dir: "ltr" },
  { id: "hr", name: "Hrvatski", english: "Croatian", dir: "ltr" },
  { id: "hu", name: "Magyar", english: "Hungarian", dir: "ltr" },
  { id: "id", name: "Bahasa Indonesia", english: "Indonesian", dir: "ltr" },
  { id: "it", name: "Italiano", english: "Italian", dir: "ltr" },
  { id: "ja", name: "日本語", english: "Japanese", dir: "ltr" },
  { id: "ko", name: "한국어", english: "Korean", dir: "ltr" },
  { id: "lt", name: "Lietuvių", english: "Lithuanian", dir: "ltr" },
  { id: "ms", name: "Bahasa Melayu", english: "Malay", dir: "ltr" },
  { id: "nb", name: "Norsk bokmål", english: "Norwegian Bokmål", dir: "ltr" },
  { id: "nl", name: "Nederlands", english: "Dutch", dir: "ltr" },
  { id: "pl", name: "Polski", english: "Polish", dir: "ltr" },
  { id: "pt-BR", name: "Português (Brasil)", english: "Portuguese (Brazil)", dir: "ltr" },
  { id: "pt-PT", name: "Português (Portugal)", english: "Portuguese (Portugal)", dir: "ltr" },
  { id: "ro", name: "Română", english: "Romanian", dir: "ltr" },
  { id: "ru", name: "Русский", english: "Russian", dir: "ltr" },
  { id: "sk", name: "Slovenčina", english: "Slovak", dir: "ltr" },
  { id: "sr", name: "Српски", english: "Serbian", dir: "ltr" },
  { id: "sv", name: "Svenska", english: "Swedish", dir: "ltr" },
  { id: "th", name: "ไทย", english: "Thai", dir: "ltr" },
  { id: "tr", name: "Türkçe", english: "Turkish", dir: "ltr" },
  { id: "uk", name: "Українська", english: "Ukrainian", dir: "ltr" },
  { id: "ur", name: "اردو", english: "Urdu", dir: "rtl" },
  { id: "vi", name: "Tiếng Việt", english: "Vietnamese", dir: "ltr" },
  { id: "zh-CN", name: "简体中文", english: "Chinese (Simplified)", dir: "ltr" },
  { id: "zh-TW", name: "繁體中文", english: "Chinese (Traditional)", dir: "ltr" },
];
