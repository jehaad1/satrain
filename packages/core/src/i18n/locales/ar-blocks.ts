import { arDatabase } from "./ar-database.ts";
import type { enBlocks } from "./en-blocks.ts";
import { join } from "./join.ts";

/** Arabic words that come with the blocks they belong to (see `en-blocks.ts`). */
export const arBlocks: { readonly [K in keyof typeof enBlocks]: string } = /* @__PURE__ */ join(
  {
    "toggle.titlePlaceholder": "عنوان القسم",
    "block.toc": "جدول المحتويات",
    "island.label": "ملاحظة مضمنة",
    "table.sortedAsc": "تم ترتيب {count} صفا حسب {column} تصاعديا",
    "table.sortedDesc": "تم ترتيب {count} صفا حسب {column} تنازليا",
    "table.sortedMixed": "تم ترتيب {count} صفا حسب {column} كنص لأن القيم مختلطة",
    "table.sortBlocked": "يحتوي هذا الجدول على صفوف مدمجة ولا يمكن ترتيبه",
    "table.sortNothing": "لا يوجد ما يمكن ترتيبه هنا",
    "upload.denied": "الرفع غير مسموح به هنا.",
    "upload.failed": "فشل رفع «{name}».",
    "upload.noUploader": "لا يمكن إضافة الصور والملفات هنا.",
    "media.loadFailed": "تعذر تحميل هذا المحتوى.",
    "media.loadFailed.image": "تعذر تحميل الصورة",
    "media.loadFailed.video": "تعذر تحميل الفيديو",
    "math.empty": "معادلة فارغة",
    "embed.loading": "جاري التحميل",
    "embed.offline": "أنت غير متصل. سيظهر عند عودة الاتصال.",
    "embed.failed": "تعذر التحميل.",
    "embed.blocked": "لا يمكن عرض هذا الموقع داخل الملاحظة.",
    "embed.open": "افتح في {site}",
    "media.caption": "أضف تعليقا",
    "media.retry": "حاول مرة أخرى",
    "media.play": "تشغيل",
    "media.pause": "إيقاف مؤقت",
    "media.seek": "موضع التشغيل",
    "upload.uploading": "جاري الرفع…",
    "upload.error": "فشل الرفع",
    "upload.interrupted": "انقطع الرفع",
    "bookmark.failed": "تعذر تحميل معاينة لهذا الرابط.",
    "noteLink.untitled": "بلا عنوان",
    "toggle.expand": "توسيع",
    "toggle.collapse": "طي",
    "toc.empty": "أضف عناوين لإنشاء جدول المحتويات.",
  } as const,
  arDatabase,
);
