import { isRecord, type JSONObject, SatrainError, sanitizeUrl } from "@satrain/core";
import { node } from "../node.ts";
import { elements, type XmlElement } from "../xml.ts";
import { COLUMN_PX, pixelSize } from "./image.ts";
import type { DocxImportOptions } from "./read.ts";
import { dropped, type ImportedAsset, type Pkg } from "./read-model.ts";

const EMU = 9525;
/** What one picture may weigh inside the document itself. */
const MOST_INSIDE = 8 * 1024 * 1024;
const MIME: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/** The first element called `name` anywhere inside. */
export function find(el: XmlElement, name: string): XmlElement | undefined {
  if (el.name === name) return el;
  for (const c of elements(el)) {
    const hit = find(c, name);
    if (hit) return hit;
  }
  return undefined;
}

const round = (n: number, digits: number): number => Number(n.toFixed(digits));

/** Address and size of a picture, read once however many places show it. */
function readPicture(pkg: Pkg, path: string, bytes: Uint8Array, mime: string) {
  let src = path;
  if (pkg.imagesAs !== "upload") {
    // Too big for a document, or a kind that is not shown from inside one: the words come in, the report names the picture.
    if (bytes.length > MOST_INSIDE || mime === "image/svg+xml" || !bytes.length) return null;
    let encoded = "";
    // A multiple of three keeps padding at the end of the last chunk.
    for (let i = 0; i < bytes.length; i += 24576)
      encoded += btoa(String.fromCharCode(...bytes.subarray(i, i + 24576)));
    src = `data:${mime};base64,${encoded}`;
  }
  if (pkg.imagesAs !== "data-uri") pkg.assets.push({ src, mime, bytes });
  const picture = { src, size: pixelSize(bytes) };
  pkg.pictures.set(path, picture);
  return picture;
}

/** Resolve each file once, then apply its address to every occurrence, including pictures in lists and tables. */
export async function storePictures(
  assets: readonly ImportedAsset[],
  blocks: readonly JSONObject[],
  store: Exclude<DocxImportOptions["images"], string | undefined>,
): Promise<ImportedAsset[]> {
  const byPath = new Map<string, ImportedAsset>();
  for (const asset of assets) {
    const name = asset.src.split("/").pop() || "image";
    const file = new File([asset.bytes.slice()], name, { type: asset.mime });
    const saved = await store(file);
    const src = sanitizeUrl(typeof saved === "string" ? saved : saved?.url, {
      schemes: ["https", "http"],
      allowDataImages: true,
    });
    if (!src || (!src.startsWith("data:") && src.length > 8192))
      throw new SatrainError("E_IO", "A Word picture has no usable address.", {
        hint: "Return a saved file or its URL from the images callback.",
      });
    byPath.set(asset.src, { ...asset, src });
  }
  function apply(block: unknown): void {
    if (!isRecord(block)) return;
    const attrs = block["attrs"];
    if (block["type"] === "image" && isRecord(attrs) && typeof attrs["src"] === "string") {
      const picture = byPath.get(attrs["src"]);
      if (picture) attrs["src"] = picture.src;
    }
    if (Array.isArray(block["content"])) block["content"].forEach(apply);
  }
  if (byPath.size) blocks.forEach(apply);
  return [...byPath.values()];
}

/**
 * An image part referenced by a drawing (or an old `w:pict`); `null` when there is none (reported by the caller),
 * `undefined` when it cannot be inside the document (reported here).
 */
export function imageOf(drawing: XmlElement, pkg: Pkg): JSONObject | null | undefined {
  const id = find(drawing, "blip")?.attrs["embed"] ?? find(drawing, "imagedata")?.attrs["id"];
  const rel = id ? pkg.rels.get(id) : undefined;
  if (!rel || rel.external) return null;
  const path = rel.target.startsWith("/")
    ? rel.target.slice(1)
    : `word/${rel.target}`.replace(/\/\.\//g, "/");
  const bytes = pkg.files.get(path);
  const mime = MIME[(path.split(".").pop() ?? "").toLowerCase()];
  if (!bytes || !mime) return null;
  const picture = pkg.pictures.get(path) ?? readPicture(pkg, path, bytes, mime);
  if (!picture) {
    dropped(pkg, "image", "src");
    return undefined;
  }
  const { src, size: natural } = picture;
  const extent = find(drawing, "extent");
  const [cx, cy] = [Number(extent?.attrs["cx"]), Number(extent?.attrs["cy"])];
  const width = cx / EMU;
  // As wide as the file is: no width of its own. Otherwise its share of the text column, which is what the editor keeps.
  const own = width > 0 && Math.round(width) !== natural?.width;
  const ratio = cx > 0 && cy > 0 ? round(cx / cy, 4) : 0;
  const stretched =
    ratio > 0 && !(natural && Math.abs(ratio / (natural.width / natural.height) - 1) < 0.01);
  const about = find(drawing, "docPr");
  const title = about?.attrs["title"];
  return node("image", {
    src,
    alt: about?.attrs["descr"] ?? "",
    ...(title ? { title } : {}),
    ...(own ? { width: Math.min(100, Math.max(5, round((width / COLUMN_PX) * 100, 3))) } : {}),
    ...(stretched ? { aspectRatio: ratio } : {}),
  });
}
