import type { SatrainEditor } from "@satrain/core";
import { type BlockItem, labelOf } from "./catalog.ts";

/**
 * Arabic names people type for a block whatever the editor's language, so an Arabic query works in an English editor
 * (an Arabic editor already matches its own labels). Matching is the same as for the English keywords.
 */
// module-state-ok: immutable lookup, never mutated
const ARABIC_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  paragraph: ["نص", "فقرة", "عادي"],
  heading1: ["عنوان", "عنوان 1", "عنوان كبير"],
  heading2: ["عنوان", "عنوان 2"],
  heading3: ["عنوان", "عنوان 3"],
  bulletList: ["قائمة", "نقطية", "نقاط"],
  orderedList: ["قائمة", "مرقمة", "ترقيم"],
  taskList: ["مهام", "مهمة", "قائمة مهام", "تحقق"],
  toggle: ["قابل للطي", "طي", "تفاصيل"],
  blockquote: ["اقتباس"],
  callout: ["تنبيه", "ملاحظة", "معلومة"],
  codeBlock: ["كود", "شيفرة", "برمجة"],
  divider: ["فاصل", "خط"],
  columns: ["أعمدة", "اعمدة", "عمودين"],
  columns3: ["أعمدة", "اعمدة", "ثلاثة أعمدة"],
  columns4: ["أعمدة", "اعمدة", "أربعة أعمدة"],
  mathBlock: ["معادلة", "رياضيات", "صيغة"],
  toc: ["فهرس", "محتويات", "جدول المحتويات"],
  table: ["جدول", "صفوف"],
  embed: ["تضمين", "فيديو", "يوتيوب"],
  bookmark: ["رابط", "إشارة", "بطاقة"],
  noteLink: ["رابط", "ملاحظة", "صفحة"],
  island: ["محرر", "بطاقة"],
  pageBreak: ["صفحة", "فاصل صفحة", "طباعة"],
  image: ["صورة"],
  video: ["فيديو"],
  audio: ["صوت", "تسجيل"],
  file: ["ملف", "مرفق"],
  database: ["جدول", "قاعدة بيانات", "بيانات"],
};

/**
 * Rank items for a typed query: exact label > exact keyword > label prefix > start of a later word or of a keyword >
 * inside the label (three letters and more); within a rank the shorter name first, then the menu's order.
 * Matching is case-insensitive and diacritic-insensitive (so Arabic harakat do not block a match).
 */
export function filterItems(
  editor: SatrainEditor,
  items: readonly BlockItem[],
  query: string,
): readonly BlockItem[] {
  const q = fold(query.trim());
  if (q === "") return items;
  const ranked: { item: BlockItem; rank: number; order: number }[] = [];
  items.forEach((item, order) => {
    const label = fold(labelOf(editor, item));
    const words = [...item.keywords, ...(ARABIC_KEYWORDS[item.id] ?? [])].map(fold);
    let rank = -1;
    // The exact name wins over a longer name that merely starts with it ("/table" is Table, not Table of contents), and
    // an exact keyword does the same in another language (an Arabic editor typing "/table" gets the table, whose Arabic
    // name does not start with the English word, before Table of contents, whose keyword merely starts with it).
    if (label === q) rank = -3;
    else if (words.some((w) => w === q)) rank = -2;
    else if (label.startsWith(q)) rank = 0;
    else if ([label, ...words].some((w) => ` ${w}`.includes(` ${q}`))) rank = 1;
    // Letters inside a word say little until there are a few ("ta" is not "attach" or "quotation").
    else if (q.length > 2 && label.includes(q)) rank = 2;
    if (rank !== -1) ranked.push({ item, rank, order });
  });
  // Among equal ranks the shorter name first ("/tab" is Table before Table of contents), then the menu's own order.
  const len = new Map(ranked.map((r) => [r.item, labelOf(editor, r.item).length]));
  return ranked
    .sort(
      (a, b) =>
        a.rank - b.rank || (len.get(a.item) ?? 0) - (len.get(b.item) ?? 0) || a.order - b.order,
    )
    .map((r) => r.item);
}

/** Locale-tolerant text for matching: case, Latin accents, Arabic diacritics and tatweel are ignored. */
export const fold = (s: string): string =>
  s
    .normalize("NFKD")
    .replaceAll(/[\p{M}\u0640]/gu, "")
    .toLowerCase();
