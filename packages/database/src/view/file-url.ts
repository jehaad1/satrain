import { isAllowedUrl } from "@satrain/core";

const PICTURE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i;
const KEPT = /^data:(?:audio\/[\w.+-]+|video\/[\w.+-]+|application\/octet-stream);base64,/i;

/** Is this address a picture? Told by its type, or by its ending. */
export const isImage = (url: string, mime?: string): boolean =>
  (mime?.startsWith("image/") ?? false) || /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(url);

/** The address when a page may load it as a picture: the web's, or a picture that is kept in the document. */
export const pictureUrl = (url: string): string | null =>
  PICTURE.test(url) || (!/^data:/i.test(url) && isAllowedUrl(url)) ? url : null;

/** The address when a file at it may be opened or saved (only the start of a kept file is looked at: it can be large). */
export const fileUrl = (url: string): string | null => (KEPT.test(url) ? url : pictureUrl(url));
