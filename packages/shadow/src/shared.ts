import type { SatrainEditor } from "@satrain/core";
import type { Accessor } from "@shadow-js/core";

/** A live prop accepts a JSX getter or a signal passed directly. */
export type Live<T> = T | Accessor<T>;

/** Read one non-callable prop or its accessor. */
export function value<T>(input: Live<T>): T {
  return typeof input === "function" ? (input as Accessor<T>)() : input; // as-ok: live values are never callbacks
}

/** Receives the mounted editor and then null when the surface goes away. */
export type EditorRef = (editor: SatrainEditor | null) => void;
