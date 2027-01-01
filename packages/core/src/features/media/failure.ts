import type { UploadKind } from "../../uploads/types.ts";
import { MEDIA_MARKS } from "./marks.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Pure: an svg of one of {@link MEDIA_MARKS} with the given class, hidden from assistive technology. */
export function drawnMark(
  doc: Document,
  kind: keyof typeof MEDIA_MARKS,
  className: string,
): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const [lines = "", filled = ""] = MEDIA_MARKS[kind].split("|");
  for (const [d, isFilled] of [
    [lines, false],
    [filled, true],
  ] as const) {
    if (!d) continue;
    const path = doc.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    if (isFilled) {
      path.setAttribute("fill", "currentColor");
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("stroke", "none");
    }
    svg.append(path);
  }
  return svg;
}

/**
 * Pure: a name a person recognizes for broken media: its alternative text or title, else the file name in its address
 * (decoded, without the query). `null` when there is nothing better than an opaque address.
 */
export function failureName(attrs: Readonly<Record<string, unknown>>, src: string): string | null {
  for (const key of ["alt", "title"]) {
    const value = attrs[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  const path = src.split(/[?#]/, 1)[0] ?? "";
  const last = path.slice(path.lastIndexOf("/") + 1);
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // A broken escape: keep the raw segment.
  }
  // Only something that reads as a file name ("tide.webp"), never an id or an empty path.
  return /^[^.\s][^/]*\.[a-z0-9]{2,5}$/i.test(name) ? name : null;
}

/** What the failure box shows and does. */
export interface FailureBox {
  readonly kind: Exclude<UploadKind, "file">;
  readonly name: string | null;
  readonly message: string;
  /** What the button says; without one nothing is to be done but wait. */
  readonly retry?: string;
  readonly onRetry?: () => void;
}

/**
 * The calm state of media that gave up loading (EC-MED-18): a drawn mark, the media's name, one line saying it did
 * not load, and "Try again". The node itself is never removed; the box goes when a later try succeeds.
 */
export function failureBox(doc: Document, box: FailureBox): HTMLElement {
  const root = doc.createElement("div");
  root.className = "satrain-media__error";
  root.contentEditable = "false";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", box.name ? `${box.message}: ${box.name}` : box.message);
  const svg = drawnMark(doc, box.kind, "satrain-media__error-mark");
  const text = doc.createElement("span");
  text.className = "satrain-media__error-text";
  if (box.name) {
    const name = doc.createElement("span");
    name.className = "satrain-media__error-name";
    name.dir = "auto";
    name.textContent = box.name;
    name.title = box.name;
    text.append(name);
  }
  const message = doc.createElement("span");
  message.className = "satrain-media__error-message";
  message.textContent = box.message;
  text.append(message);
  root.append(svg, text);
  if (!box.retry || !box.onRetry) return root;
  const retry = doc.createElement("button");
  retry.type = "button";
  retry.className = "satrain-media__retry";
  retry.textContent = box.retry;
  retry.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection in the editor
  retry.addEventListener("click", box.onRetry);
  root.append(retry);
  return root;
}
