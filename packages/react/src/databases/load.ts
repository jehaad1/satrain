import type { ComponentType } from "react";
import { addIcons } from "../ui/icon.tsx";

/** `<DatabaseBlocks>` as the editor mounts it itself. */
export type BuiltinDatabases = ComponentType<{ readonly fallback?: boolean }>;

/**
 * Whether the page has no network now. Chromium does not ask a second time for a module it could not fetch, for as long
 * as the page is open, so the code is not even asked for then. An app that keeps itself for offline use has its own way.
 */
const offline = async (): Promise<boolean> =>
  !navigator.onLine &&
  !navigator.serviceWorker?.controller &&
  location.protocol.startsWith("http") &&
  !(await fetch(location.href, { method: "HEAD", cache: "no-store" }).catch(() => null));

const fetchThem = () => Promise.all([import("@satrain/database"), import("../i18n/more.ts")]);

/**
 * The views of the built-in database with their drawings (they bring their words), or `null` without a network. Rejects
 * when they cannot be had on this page any more: some builds can ask again, so it is tried twice, a browser cannot.
 */
export async function loadDatabases(): Promise<BuiltinDatabases | null> {
  if (await offline()) return null;
  const [{ DatabaseBlocks }, { MORE_ICONS }] = await fetchThem().catch(async () => {
    await new Promise((again) => setTimeout(again, 1000));
    return fetchThem();
  });
  addIcons(MORE_ICONS);
  return DatabaseBlocks;
}
