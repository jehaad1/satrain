import { type LazyChunk, lazyChunk } from "../../internal/lazy-marks.ts";
import { DOMSerializer, type ProseNode } from "../../kernel/index.ts";
import type { UploadKind } from "../../uploads/types.ts";
import type { AudioPlayer, AudioPlayerLabels } from "./audio-player.ts";
import type { UploadBridge } from "./bridge.ts";
import { drive, isNetworkUrl, type LoadState, shouldDefer } from "./loader.ts";

/** The slice of a TipTap node-view renderer's props the media view needs. */
export interface MediaViewProps {
  readonly node: ProseNode;
  readonly HTMLAttributes: Record<string, unknown>;
  readonly editor: { readonly options: { readonly element?: HTMLElement | null } };
}

/** What PM expects from a node view. */
export interface MediaDomView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement | null;
  update(node: ProseNode): boolean;
  ignoreMutation(mutation: { readonly target: Node; readonly type: string }): boolean;
  stopEvent(event: Event): boolean;
  destroy(): void;
}

/** The words around a picture, a film or a sound, in the language of the editor. */
export interface MediaLabels extends AudioPlayerLabels {
  readonly failed: string;
  readonly retry: string;
}

/** Inputs of {@link mediaView} supplied by the node definition. */
export interface MediaViewConfig {
  readonly kind: Exclude<UploadKind, "file">;
  readonly uploads: UploadBridge;
  /** The same structure `renderHTML` produces (`deferSrc`: leave `src` off the element until it is signed). */
  readonly render: (
    attrs: Record<string, unknown>,
    html: Record<string, unknown>,
    deferSrc: boolean,
  ) => unknown;
  /** Read when they are shown; what stands there already is written anew by `editor/locale.ts`. */
  readonly labels: MediaLabels;
}

/**
 * The audio player's chunk: fetched by the first audio block an editor draws (internal; tests load it up front).
 *
 * @example
 * await audioPlayerChunk.load();
 * @since 0.1.0
 */
export const audioPlayerChunk: LazyChunk<typeof import("./audio-player.ts")> =
  /* @__PURE__ */ lazyChunk(() => import("./audio-player.ts"));

/**
 * The error box's chunk: fetched by the first media that fails to load, never by a document that loads fine
 * (internal; tests load it up front).
 *
 * @example
 * await mediaFailureChunk.load();
 * @since 0.1.0
 */
export const mediaFailureChunk: LazyChunk<typeof import("./failure.ts")> =
  /* @__PURE__ */ lazyChunk(() => import("./failure.ts"));

/** `figure > frame(img|video|audio, error) + figcaption`, with load handling around the element. */
export function mediaView(config: MediaViewConfig, props: MediaViewProps): MediaDomView {
  const doc = props.editor.options.element?.ownerDocument ?? globalThis.document;
  const loader = config.uploads.loader;
  const src = typeof props.node.attrs["src"] === "string" ? props.node.attrs["src"] : null;
  const defer = src !== null && shouldDefer(loader, src);
  const { dom, contentDOM } = DOMSerializer.renderSpec(
    doc,
    config.render(props.node.attrs, props.HTMLAttributes, defer) as never, // as-ok: the DOMOutputSpec renderHTML builds
  );
  const figure = dom as HTMLElement; // as-ok: the spec's root is a <figure>
  const element = figure.querySelector<HTMLImageElement | HTMLMediaElement>("img, video, audio");
  const frame = figure.querySelector<HTMLElement>(".satrain-media__frame");
  let driver: ReturnType<typeof drive> | null = null;
  const { labels } = config;
  let player: AudioPlayer | null = null;
  let disposed = false;
  if (config.kind === "audio" && element instanceof HTMLAudioElement && frame) {
    const ready = audioPlayerChunk.peek();
    if (ready) {
      player = ready.audioPlayer(doc, element, labels);
      frame.append(player.dom);
    } else {
      // The player's own row holds its place (no native controls flash) until its chunk arrives.
      element.removeAttribute("controls");
      const shell = doc.createElement("div");
      shell.className = "satrain-player";
      shell.setAttribute("contenteditable", "false");
      frame.append(shell);
      audioPlayerChunk.load().then(
        (m) => {
          if (disposed) return;
          player = m.audioPlayer(doc, element, labels);
          shell.replaceWith(player.dom);
        },
        () => {
          if (disposed) return;
          shell.remove(); // offline: the browser's own controls
          element.setAttribute("controls", "");
        },
      );
    }
  }
  if (element && frame && src !== null && isNetworkUrl(src)) {
    // The error box exists only while the media is broken (and never in a document that loads fine).
    let failure: HTMLElement | null = null;
    let broken = false;
    const showFailure = (): void => {
      if (failure || !broken || disposed) return;
      const m = mediaFailureChunk.peek();
      // Its chunk comes with the first failure; still broken when it is here, the box is drawn then.
      if (!m) return void mediaFailureChunk.load().then(showFailure, () => undefined);
      failure = m.failureBox(doc, {
        kind: config.kind,
        name: m.failureName(props.node.attrs, src),
        message: labels.failed,
        retry: labels.retry,
        onRetry: () => driver?.retry(),
      });
      frame.append(failure);
    };
    const shape = (): void => {
      const { naturalWidth: w, naturalHeight: h } = element as HTMLImageElement; // as-ok: the element of an image block
      if (!h) return;
      figure.dataset["ratio"] = String(w / h);
      figure.style.setProperty("--satrain-media-ratio", String(w / h));
      figure.style.setProperty("--satrain-media-natural", String(w));
    };
    const report = (state: LoadState, attempt: number): void => {
      figure.dataset["loadState"] = state;
      if (attempt > 0) figure.dataset["loadAttempt"] = String(attempt);
      else delete figure.dataset["loadAttempt"];
      broken = state === "error";
      // Its shape was not known (an address was pasted): from here on it is a picture like the others.
      if (state === "ready" && config.kind === "image" && !figure.dataset["ratio"]) shape();
      if (broken) showFailure();
      else {
        failure?.remove();
        failure = null;
      }
    };
    driver = drive(loader, { element, kind: config.kind, report }, src, defer);
  }
  // No address, or one that is refused: a box says so, else there is nothing to see, to press or to delete (EC-MED-60).
  if (frame && src === null && props.node.attrs["uploadId"] == null) {
    figure.dataset["loadState"] = "error";
    mediaFailureChunk.load().then(
      (m) => {
        const name = m.failureName(props.node.attrs, "");
        if (!disposed && frame.isConnected)
          frame.append(m.failureBox(doc, { kind: config.kind, name, message: labels.failed }));
      },
      () => undefined,
    );
  }
  // Still going up: the file itself stands here, and behind the uploaded one until that has loaded (EC-MED-17).
  const id = props.node.attrs["uploadId"];
  const pending =
    frame && src === null && typeof id === "string"
      ? config.uploads.draw?.({ figure, frame, kind: config.kind, id })
      : undefined;
  if (frame && element && src !== null) config.uploads.handOver?.(src, frame, element);
  let current = props.node;
  return {
    dom: figure,
    contentDOM: contentDOM ?? null,
    update(node) {
      if (!node.sameMarkup(current)) return false; // a changed `src`/size rebuilds the view (and its loader)
      current = node;
      return true;
    },
    // Only the caption is editable content; the loader's state attributes and the error box are ours.
    ignoreMutation: (m) => !(contentDOM?.contains(m.target) ?? false) && m.type !== "selection",
    // The controls of a sound and "Try again" are their own; a press beside them selects the block, as on a picture.
    stopEvent: ({ target }) => {
      const el = target instanceof Element ? target : null;
      return frame?.contains(el) === true && el?.closest("button, input") !== null;
    },
    destroy: () => {
      disposed = true;
      pending?.();
      driver?.dispose();
      player?.dispose();
    },
  };
}
