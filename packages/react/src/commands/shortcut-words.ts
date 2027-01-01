/** The groups of the shortcuts list, in the order a person needs them. */
export const GROUPS = ["text", "blocks", "select", "table", "page", "more"] as const;
/** One of {@link GROUPS}. */
export type ShortcutGroup = (typeof GROUPS)[number];

const GROUP_NAMES: Readonly<Record<ShortcutGroup, readonly [en: string, ar: string]>> = {
  text: ["Text", "النص"],
  blocks: ["Blocks", "الكتل"],
  select: ["Select and move", "التحديد والنقل"],
  table: ["Tables", "الجداول"],
  page: ["Page", "الصفحة"],
  more: ["More", "المزيد"],
};

/**
 * What each shortcut does, in the words of the person who presses it (the registry's own descriptions are for
 * developers). One that is missing here, a host's own, is listed under "More" with the description it came with.
 */
// module-state-ok: immutable catalogue
const WORDS: Readonly<Record<string, readonly [ShortcutGroup, en: string, ar: string]>> = {
  "bold.toggleBold": ["text", "Bold", "غامق"],
  "italic.toggleItalic": ["text", "Italic", "مائل"],
  "underline.toggleUnderline": ["text", "Underline", "تسطير"],
  "strike.toggleStrike": ["text", "Strikethrough", "يتوسطه خط"],
  "code.toggleCode": ["text", "Code", "شيفرة"],
  "highlight.toggleHighlight": ["text", "Highlight", "تمييز"],
  "superscript.toggleSuperscript": ["text", "Superscript", "نص علوي"],
  "subscript.toggleSubscript": ["text", "Subscript", "نص سفلي"],
  "ui.link": ["text", "Add or edit a link", "إضافة رابط أو تعديله"],
  "link.unsetLink": ["text", "Remove the link", "إزالة الرابط"],
  "comment.requestComment": ["text", "Comment", "تعليق"],
  "behaviors.clearFormatting": ["text", "Clear formatting", "مسح التنسيق"],
  "hardBreak.setHardBreak": ["text", "New line in the same block", "سطر جديد في الكتلة نفسها"],
  "paragraph.setParagraph": ["blocks", "Text", "نص"],
  "heading.toggleHeading": ["blocks", "Headings, by level", "العناوين حسب المستوى"],
  "bulletList.toggle": ["blocks", "Bulleted list", "قائمة نقطية"],
  "orderedList.toggle": ["blocks", "Numbered list", "قائمة مرقمة"],
  "taskList.toggle": ["blocks", "To-do list", "قائمة مهام"],
  "blockquote.toggleBlockquote": ["blocks", "Quote", "اقتباس"],
  "codeBlock.toggleCodeBlock": ["blocks", "Code block", "كتلة برمجية"],
  "behaviors.indent": ["blocks", "Move in", "إزاحة للداخل"],
  "behaviors.outdent": ["blocks", "Move out", "إزاحة للخارج"],
  "behaviors.exitBelow": [
    "blocks",
    "Tick a task, fold a section or go on below",
    "إنجاز مهمة أو طي قسم أو المتابعة أسفله",
  ],
  "behaviors.duplicateBlock": ["blocks", "Duplicate", "تكرار"],
  "ui.blockMenu": ["blocks", "Block menu", "قائمة الكتلة"],
  "due.dueToday": ["blocks", "Due today", "مستحق اليوم"],
  "behaviors.selectBlock": ["select", "Select the block", "تحديد الكتلة"],
  "behaviors.selectAll": ["select", "Select all, step by step", "تحديد الكل خطوة بخطوة"],
  "behaviors.expandSelection": ["select", "Select more", "توسيع التحديد"],
  "behaviors.contractSelection": ["select", "Select less", "تضييق التحديد"],
  "behaviors.moveBlockUp": ["select", "Move up", "نقل لأعلى"],
  "behaviors.moveBlockDown": ["select", "Move down", "نقل لأسفل"],
  "ui.bubble": ["select", "Go to the text tools", "الانتقال إلى أدوات النص"],
  "table.tab": ["table", "Next cell", "الخلية التالية"],
  "table.shiftTab": ["table", "Previous cell", "الخلية السابقة"],
  "table.rowBelow": ["table", "Add a row below", "إضافة صف أسفله"],
  "table.rowAbove": ["table", "Add a row above", "إضافة صف أعلاه"],
  "table.columnAfter": ["table", "Add a column after", "إضافة عمود بعده"],
  "table.columnBefore": ["table", "Add a column before", "إضافة عمود قبله"],
  "table.moveRowUp": ["table", "Move the row up", "نقل الصف لأعلى"],
  "table.moveRowDown": ["table", "Move the row down", "نقل الصف لأسفل"],
  "table.moveColumnBefore": ["table", "Move the column back", "نقل العمود للخلف"],
  "table.moveColumnAfter": ["table", "Move the column on", "نقل العمود للأمام"],
  "history.undo": ["page", "Undo", "تراجع"],
  "history.redo": ["page", "Redo", "إعادة"],
  "ui.find": ["page", "Find and replace", "بحث واستبدال"],
  "ui.palette": ["page", "Commands", "الأوامر"],
  "ui.shortcuts": ["page", "Keyboard shortcuts", "اختصارات لوحة المفاتيح"],
  "ghost.ghostAccept": ["more", "Take the suggestion", "قبول الاقتراح"],
  "ghost.ghostAcceptWord": ["more", "Take its next word", "قبول كلمته التالية"],
  "ghost.ghostDismiss": ["more", "Dismiss the suggestion", "تجاهل الاقتراح"],
};

/** Keys that do in every editor what is printed on them: not worth a line in the list. */
// module-state-ok: immutable lookup
const PLAIN: ReadonlySet<string> = new Set([
  "behaviors.enter",
  "behaviors.enterModal",
  "behaviors.backspace",
  "behaviors.deleteForward",
  "behaviors.listTab",
  "behaviors.blockUp",
  "behaviors.blockDown",
  "listItem.split",
  "listItem.sink",
  "listItem.lift",
]);

/** The words above as message catalogues, for `editor.t.extend` (hosts add a language the same way). */
export const SHORTCUT_MESSAGES: Readonly<Record<string, Readonly<Record<string, string>>>> =
  Object.fromEntries(
    (["en", "ar"] as const).map((locale, i) => [
      locale,
      Object.fromEntries([
        ...GROUPS.map((g) => [`keys.group.${g}`, GROUP_NAMES[g][i] ?? ""]),
        ...Object.entries(WORDS).map(([id, word]) => [`keys.${id}`, word[i + 1] ?? ""]),
      ]),
    ]),
  );

/** The group a shortcut is listed in; `null` when it is not worth a line. */
export function groupOf(id: string): ShortcutGroup | null {
  return PLAIN.has(id) ? null : (WORDS[id]?.[0] ?? "more");
}
/** The place of a shortcut in its group: the order of the list above, a host's own after it. */
export function placeOf(id: string): number {
  const at = Object.keys(WORDS).indexOf(id);
  return at < 0 ? Number.MAX_SAFE_INTEGER : at;
}
