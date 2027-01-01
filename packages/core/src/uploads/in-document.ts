import { readBytes } from "./bytes.ts";
import type { Uploader, UploadMeta } from "./types.ts";

/** Pictures up to this size (bytes) are kept exactly as they are. */
const AS_IS = 1024 * 1024;
/** The longest side (px) of a picture that is made smaller: sharp across a page on a dense screen. */
const LONGEST = 2400;
/** Whatever cannot be made smaller has to fit in here: the document carries it everywhere it goes. */
const MAX_KEPT = 8 * 1024 * 1024;

type Canvas = Pick<HTMLCanvasElement, "width" | "height" | "getContext" | "toBlob">;
interface Host {
  readonly document?: Document;
  readonly Image?: new () => HTMLImageElement;
  readonly URL: typeof URL;
}

/** Decode a picture the way the page would (an `<img>` also turns a photo upright and knows SVG). */
async function decode(host: Host, blob: Blob): Promise<HTMLImageElement | null> {
  if (!host.Image || !host.URL.createObjectURL) return null;
  const url = host.URL.createObjectURL(blob);
  try {
    const img = new host.Image();
    img.src = url;
    await img.decode();
    return img.naturalWidth > 0 || blob.type.includes("svg") ? img : null;
  } catch {
    return null;
  } finally {
    host.URL.revokeObjectURL(url);
  }
}

const encode = (canvas: Canvas, type: string): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, 0.88));

/**
 * A picture ready to live in the document. Small ones stay as they are, byte for byte. A large photo is drawn at a size
 * that is still sharp, and kept only when that saves something. An SVG becomes pixels, because a document never holds
 * one as data (it can carry script). An animated GIF would lose its motion, so it is not touched.
 */
async function fit(file: Blob, mime: string): Promise<{ blob: Blob; mime: string }> {
  const svg = mime === "image/svg+xml";
  if (!svg && (file.size <= AS_IS || mime === "image/gif")) return { blob: file, mime };
  const host = globalThis as unknown as Host; // as-ok: optional browser globals, each checked before use
  const img = await decode(host, file.type === mime ? file : file.slice(0, file.size, mime));
  const canvas = host.document?.createElement("canvas") as Canvas | undefined; // as-ok: a canvas element
  const pen = canvas?.getContext("2d");
  if (!img || !canvas || !pen) {
    if (svg) throw new Error("this SVG cannot be drawn");
    return { blob: file, mime };
  }
  const width = img.naturalWidth || 1200;
  const height = img.naturalHeight || 800;
  const scale = Math.min(svg ? 2 : 1, LONGEST / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  pen.drawImage(img, 0, 0, canvas.width, canvas.height);
  // A browser that cannot write WebP answers with a PNG: right for a drawing, far too big for a photo.
  let out = await encode(canvas, "image/webp");
  if (out?.type !== "image/webp" && mime === "image/jpeg") out = await encode(canvas, "image/jpeg");
  if (!out || (!svg && out.size >= file.size)) return { blob: file, mime };
  return { blob: out, mime: out.type };
}

async function toDataUrl(blob: Blob, mime: string): Promise<string> {
  const bytes = new Uint8Array(await readBytes(blob));
  let text = "";
  // In parts: a call takes only so many arguments. A multiple of 3 keeps the parts free of padding.
  for (let i = 0; i < bytes.length; i += 24_576)
    text += globalThis.btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576)));
  return `data:${mime};base64,${text}`;
}

/** What an address with the bytes says the file is: pictures, sound and video play; any other file is only saved. */
const addressType = ({ kind }: UploadMeta, mime: string): string =>
  kind === "file" ? "application/octet-stream" : mime;

/** Turn a file into an address that holds the file itself. */
export const keepInDocument: NonNullable<Uploader["upload"]> = async ({ file, meta, signal }) => {
  const kept = meta.kind === "image" ? await fit(file, meta.mime) : { blob: file, mime: meta.mime };
  if (kept.blob.size > MAX_KEPT) throw new Error("too large to keep in the document");
  const url = await toDataUrl(kept.blob, addressType(meta, kept.mime));
  if (signal.aborted) throw signal.reason;
  return { url };
};
