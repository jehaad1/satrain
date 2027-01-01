import type { UploadBridge } from "../features/media/bridge.ts";
import { drawnMark, failureBox } from "../features/media/failure.ts";
import type { Translator } from "../i18n/translator.ts";
import type { UploadManager } from "./manager.ts";
import type { UploadKind } from "./types.ts";

/** Where a placeholder is drawn. */
export interface PlaceholderPlace {
  readonly figure: HTMLElement;
  readonly frame: HTMLElement;
  readonly kind: Exclude<UploadKind, "file">;
  readonly id: string;
}

/** What {@link drawPlaceholder} needs from the editor. */
export interface PlaceholderDeps {
  readonly bridge: UploadBridge;
  readonly manager: UploadManager;
  readonly t: Translator;
  readonly attach: (id: string, file: File) => Promise<boolean>;
  readonly cancel: (id: string) => void;
}

/** The file that is on its way, as a picture of this computer. */
interface Local {
  readonly url: string;
  /** Width by height, when it is known. */
  ratio: number | null;
}

const PREVIEW = "--satrain-media-preview";
const RATIO = "--satrain-media-ratio";
// module-state-ok: a cache keyed by the editor's own bridge, dropped with it
const LOCALS = new WeakMap<UploadBridge, Map<string, Local>>();

function localsOf(bridge: UploadBridge): Map<string, Local> {
  const known = LOCALS.get(bridge);
  if (known) return known;
  const made = new Map<string, Local>();
  LOCALS.set(bridge, made);
  bridge.release = () => {
    for (const { url } of made.values()) URL.revokeObjectURL(url);
    made.clear();
  };
  bridge.handOver = (src, frame, element) => handOver(bridge, made, src, frame, element);
  return made;
}

/** The uploaded picture is still on its way back: the one from this computer stands behind it until then (EC-MED-17). */
function handOver(
  bridge: UploadBridge,
  locals: Map<string, Local>,
  src: string,
  frame: HTMLElement,
  element: HTMLElement,
): void {
  const id = bridge.manager?.list().find((r) => r.url === src)?.id;
  const local = id === undefined ? undefined : locals.get(id);
  if (id === undefined || !local) return;
  frame.style.setProperty(PREVIEW, `url("${local.url}")`);
  if (local.ratio) frame.style.setProperty(RATIO, String(local.ratio));
  const clear = (): void => {
    frame.style.removeProperty(PREVIEW);
    frame.style.removeProperty(RATIO);
    if (locals.get(id) !== local) return;
    locals.delete(id);
    URL.revokeObjectURL(local.url);
  };
  const shown = (): void => {
    // Loaded is not painted yet: the picture is decoded first, or the frame is empty for a moment.
    if (element instanceof HTMLImageElement) element.decode().then(clear, clear);
    else clear();
  };
  element.addEventListener("load", shown, { once: true });
  element.addEventListener("loadeddata", shown, { once: true });
}

/** The file itself, seen at once: a picture, or the first frame of a video. */
function preview(place: PlaceholderPlace, file: Blob, locals: Map<string, Local>): HTMLElement {
  const doc = place.frame.ownerDocument;
  const local = locals.get(place.id) ?? { url: URL.createObjectURL(file), ratio: null };
  locals.set(place.id, local);
  const root = doc.createElement("div");
  root.className = "satrain-media__preview";
  const known = place.figure.dataset["ratio"] !== undefined;
  const shape = (width: number, height: number): void => {
    if (known || !width || !height) return;
    local.ratio = width / height;
    place.frame.style.setProperty(RATIO, String(local.ratio));
  };
  if (place.kind === "video") {
    const video = doc.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.tabIndex = -1;
    video.setAttribute("aria-hidden", "true");
    video.addEventListener("loadedmetadata", () => shape(video.videoWidth, video.videoHeight));
    video.addEventListener("error", () => root.remove());
    video.src = `${local.url}#t=0.1`;
    root.append(video);
    return root;
  }
  root.style.setProperty(PREVIEW, `url("${local.url}")`);
  const probe = new Image();
  probe.onload = () => shape(probe.naturalWidth, probe.naturalHeight);
  probe.onerror = () => root.remove(); // a kind of picture this browser cannot draw: the plain box
  probe.src = local.url;
  return root;
}

/** One thin line that fills as the file goes up; it comes only when the upload takes a moment. */
function progressLine(doc: Document, label: string): { dom: HTMLElement; set(part: number): void } {
  const dom = doc.createElement("div");
  dom.className = "satrain-media__progress";
  dom.setAttribute("role", "progressbar");
  dom.setAttribute("aria-label", label);
  dom.setAttribute("aria-valuemin", "0");
  dom.setAttribute("aria-valuemax", "100");
  return {
    dom,
    set(part) {
      dom.setAttribute("aria-valuenow", String(Math.round(part * 100)));
      dom.style.setProperty("--satrain-media-part", String(part));
    },
  };
}

/** The cross on the picture that stops its upload. */
function cancelButton(doc: Document, label: string, onPress: () => void): HTMLButtonElement {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "satrain-media__cancel";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.append(drawnMark(doc, "cross", "satrain-media__cancel-mark"));
  button.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection in the editor
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    onPress();
  });
  return button;
}

/** Ask for the file again (the computer's own window). */
function chooseFile(place: PlaceholderPlace, attach: PlaceholderDeps["attach"]): void {
  const input = place.frame.ownerDocument.createElement("input");
  input.type = "file";
  input.accept = `${place.kind}/*`;
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void attach(place.id, file);
  });
  input.click();
}

/**
 * What stands in for media that is still going up: the file itself with a thin line of progress; when the upload fails,
 * the same picture, one line saying so and "Retry" in the same place, or that it waits for the connection (EC-MED-09);
 * without its bytes, "Choose the file again" (EC-MED-15). Returns the function that takes it away.
 */
export function drawPlaceholder(place: PlaceholderPlace, deps: PlaceholderDeps): () => void {
  const { figure, frame, kind, id } = place;
  const { manager, t, bridge } = deps;
  const doc = frame.ownerDocument;
  const locals = localsOf(bridge);
  const root = doc.createElement("div");
  root.className = "satrain-media__pending";
  root.dataset["kind"] = kind;
  const file = manager.file(id);
  if (file && kind !== "audio") root.append(preview(place, file, locals));
  const line = progressLine(doc, t.t("upload.uploading"));
  const stop = cancelButton(doc, t.t("upload.cancel"), () => deps.cancel(id));
  root.append(line.dom, stop);
  let box: HTMLElement | null = null;
  const draw = (): void => {
    const state = figure.dataset["uploadState"];
    const record = manager.get(id);
    line.set(record && record.total > 0 ? Math.min(1, record.loaded / record.total) : 0);
    const stopped = state === "failed" || state === "interrupted";
    const waiting = !stopped && record?.waiting === true;
    line.dom.hidden = stopped || waiting;
    stop.hidden = stopped;
    box?.remove();
    box = null;
    if (!stopped && !waiting) return;
    const name = record?.meta.name ?? null;
    if (waiting) {
      box = failureBox(doc, { kind, name, message: t.t("upload.waiting") });
      root.insertBefore(box, stop);
      return;
    }
    const failed = state === "failed";
    box = failureBox(doc, {
      kind,
      name,
      message: t.t(failed ? "upload.error" : "upload.interrupted"),
      retry: t.t(failed ? "upload.retry" : "upload.chooseFile"),
      onRetry: () => (failed ? void manager.retry(id) : chooseFile(place, deps.attach)),
    });
    root.append(box);
  };
  frame.append(root);
  draw();
  // The state is a decoration of the block, so it is read where it is written.
  const watch = new MutationObserver(draw);
  watch.observe(figure, { attributes: true, attributeFilter: ["data-upload-state"] });
  const off = manager.subscribe((e) => {
    if (e.type !== "done" && e.record.id === id) draw();
  });
  return () => {
    watch.disconnect();
    off();
    root.remove();
    const local = locals.get(id);
    // Moved, or done and handed to the picture itself: it is still needed. Deleted: it is not.
    if (!local || manager.get(id)) return;
    locals.delete(id);
    URL.revokeObjectURL(local.url);
  };
}
