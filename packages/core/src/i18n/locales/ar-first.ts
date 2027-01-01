import type { enFirst } from "./en-first.ts";

/** The default hint for an empty document, also used to recognize a host override. */
export const arPlaceholder = "اكتب شيئا…";

/** Arabic messages of the editor's first paint and of its engine (see `en-first.ts`). */
export const arFirst: { readonly [K in keyof typeof enFirst]: string } = {
  "editor.label": "محرر النصوص المنسقة",
  "editor.placeholder": arPlaceholder,
  "slash.typing": "ابحث عن كتلة",
  "editor.blockPlaceholder": "اكتب، أو أدخل / لإضافة كتلة",
  "block.heading": "عنوان {level}",
  "task.checkbox": "مهمة: {text}",
  "task.checkboxEmpty": "مهمة فارغة",
  "mark.bold": "غامق",
  "style.default": "افتراضي",
  "copy.denied": "تم منع النسخ بسبب سياسة مؤسستك.",
  "copy.done": "تم النسخ بصيغة {format}.",
  "copy.failed": "تعذر النسخ إلى الحافظة.",
  "paste.denied": "تم منع اللصق بسبب سياسة مؤسستك.",
  "paste.plain": "تم اللصق كنص عادي لأن جزءا من المحرر لم يتم تحميله.",
  "paste.failed": "تعذر اللصق. تحقق من اتصالك وحاول مجددا.",
  "journal.degraded": "تعذر حفظ نسخة احتياطية من تغييراتك في هذا المتصفح. احفظ عملك.",
  "safe.title": "هذا المستند للقراءة فقط",
  "safe.body": "تعذر تحميل جزء منه بأمان. محتواك محفوظ.",
  "safe.copy": "نسخ المحتوى الخام",
  "error.title": "واجه المحرر مشكلة",
  "error.retry": "حاول مرة أخرى",
  "lock.blocked": "هذه الكتلة مقفلة",
  "limit.blocks": "هذا المستند محدود بـ {max} كتلة.",
  "limit.depth": "لا يمكن تداخل المحتوى أكثر من {max} مستويات.",
  "limit.characters": "هذا المستند محدود بـ {max} حرف.",
  "date.invalid": "تاريخ غير صالح",
  "sync.denied":
    "أزيلت صلاحيتك للوصول إلى هذا المستند. تغييراتك غير المرسلة ما زالت هنا: انسخها أو صدرها قبل المغادرة.",
  "comment.noSelection": "حدد بعض النص أولا.",
  "history.undone": "تم التراجع",
  "history.redone": "تمت الإعادة",
  "block.moved": "تم النقل إلى الموضع {position} من {count}",
};
