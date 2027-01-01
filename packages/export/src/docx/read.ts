import { type JSONObject, SatrainError } from "@satrain/core";
import { first, parseXml } from "../xml.ts";
import { DEFAULT_ZIP_LIMITS, readZipAsync, type ZipLimits } from "../zip.ts";
import { readBody } from "./read-blocks.ts";
import { storePictures } from "./read-image.ts";
import { type DocxImportReport, type ImportedAsset, loadPackage, lossesOf } from "./read-model.ts";

type ImageAddress = string | { readonly url: string } | null;

/** Options of {@link fromDocx}. */
export interface DocxImportOptions {
  /**
   * Inline pictures and return the original files in `assets` (default, `"asset"`).
   * `"data-uri"` inlines without returning files. Pass `editor.uploads.storeFile` or your own
   * function to store each picture once before loading. A missing or invalid address rejects the import.
   */
  readonly images?: "asset" | "data-uri" | ((file: File) => ImageAddress | Promise<ImageAddress>);
  readonly limits?: ZipLimits;
}

/** The result of {@link fromDocx}. */
export interface DocxImport {
  /** A Satrain document (`doc`), to pass to `editor.setContent` (which sanitizes it like any other content). */
  readonly json: JSONObject;
  readonly assets: readonly ImportedAsset[];
  readonly report: DocxImportReport;
}

const decoder = new TextDecoder();

/**
 * Import a Word `.docx`: headings (styles and outline levels), paragraphs, lists (bullet/ordered, nested, task glyphs),
 * tables (column/row spans, header rows), block quotes, code, images, links (http/https/mailto/tel only), bold /
 * italic / underline / strike / sub- / superscript / monospace / highlight, alignment and right-to-left paragraphs.
 * Comments, footnotes, headers/footers, text boxes, fonts, colors, equations… are not representable: they are
 * dropped or flattened and **listed in the report**. Hostile archives are bounded (entries, inflated size, XML depth,
 * no DOCTYPE/entities, unsafe link schemes dropped).
 *
 * @example
 * const { json, assets, report } = await fromDocx(new Uint8Array(await file.arrayBuffer()));
 * @since 0.1.0
 */
export async function fromDocx(
  bytes: Uint8Array,
  options: DocxImportOptions = {},
): Promise<DocxImport> {
  const entries = await readZipAsync(bytes, options.limits ?? DEFAULT_ZIP_LIMITS);
  const files = new Map(entries.map((e) => [e.path, e.data]));
  const main = files.get("word/document.xml");
  if (!main)
    throw new SatrainError("E_SCHEMA", "Not a Word document: word/document.xml is missing.");
  const images = options.images ?? "asset";
  const pkg = loadPackage(files, typeof images === "function" ? "upload" : images);
  for (const [path, type] of [
    ["word/footnotes.xml", "footnote"],
    ["word/endnotes.xml", "footnote"],
    ["word/comments.xml", "comment"],
  ] as const) {
    const part = files.get(path);
    if (part && /<w:(footnote|endnote|comment)\b[^<>]*w:id="[1-9]/.test(decoder.decode(part)))
      pkg.losses.set(type, { type, attrs: new Set(["*"]), count: 1 });
  }
  for (const name of files.keys()) {
    if (/^word\/(header|footer)\d*\.xml$/.test(name)) {
      pkg.losses.set("headerFooter", { type: "headerFooter", attrs: new Set(["*"]), count: 1 });
      break;
    }
  }
  const body = first(parseXml(decoder.decode(main)), "body");
  const blocks = body ? readBody(body, pkg) : [];
  return {
    json: { type: "doc", content: blocks.length > 0 ? blocks : [{ type: "paragraph" }] },
    assets:
      typeof images === "function" ? await storePictures(pkg.assets, blocks, images) : pkg.assets,
    report: { format: "docx", level: "L2", losses: lossesOf(pkg) },
  };
}
