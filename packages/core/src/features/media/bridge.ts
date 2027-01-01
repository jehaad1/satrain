import type { EditorState, Transaction } from "../../kernel/index.ts";
import type { UploadManager } from "../../uploads/manager.ts";
import type { PlaceholderPlace } from "../../uploads/placeholder.ts";
import { createMediaLoader, type MediaLoader } from "./loader.ts";

/** Per-editor link between the document plugin and the upload manager (created with the editor, bound later). */
export interface UploadBridge {
  /** The manager, or `null` when the editor has no `uploader`. */
  manager: UploadManager | null;
  /** Placeholders deleted by the user (so their uploads are aborted); installed by the editor. */
  onDeleted: ((ids: readonly string[]) => void) | null;
  /** Finished uploads whose placeholder came back (redo, paste) get their address; `null` when there is none. */
  restore: ((state: EditorState, ids: Iterable<string>) => Transaction | null) | null;
  /** Placeholders that are in the text again (undo, redo, paste) without an upload; installed by the editor. */
  onBack: ((ids: readonly string[]) => void) | null;
  /** A durable copy of the unfinished uploads is being re-queued (their placeholders show "uploading", not "interrupted"). */
  resuming: boolean;
  /** What is said of a file that waits for the connection: its words come with the queue. */
  waiting: (() => string) | null;
  /** Draws what stands in for media that is still going up; returns what takes it away. */
  draw: ((place: PlaceholderPlace) => () => void) | null;
  /** The local picture stands behind the uploaded one until that has loaded (there once something was uploaded). */
  handOver: ((src: string, frame: HTMLElement, element: HTMLElement) => void) | null;
  /** Lets go of the local pictures; installed with `handOver`. */
  release: (() => void) | null;
  /** Load handling shared by this editor's media views: signed URLs and retries (EC-MED-18/19). */
  readonly loader: MediaLoader;
}

/** A fresh, unbound bridge. */
export const createUploadBridge = (): UploadBridge => ({
  manager: null,
  onDeleted: null,
  restore: null,
  onBack: null,
  resuming: false,
  waiting: null,
  draw: null,
  handOver: null,
  release: null,
  loader: createMediaLoader(),
});
