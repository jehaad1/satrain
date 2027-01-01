import type { LocaleDefinition } from "../i18n/types.ts";
import { later } from "../internal/later.ts";
import type { Kernel } from "../kernel/index.ts";
import type { Compiled } from "./compile.ts";

/**
 * `editor.setLocale`: the code for it is fetched the first time, and the last language asked for wins. Without a network
 * it is fetched when there is one again, not before: Chromium asks only once for a module it could not get.
 */
export function localeSetter(
  compiled: Compiled,
  kernel: Kernel,
  gone: () => boolean,
  changed: () => void,
): (next: LocaleDefinition) => void {
  let wanted = compiled.locale;
  let here = false;
  const done = (): boolean =>
    gone() ||
    (wanted.id === compiled.locale.id &&
      wanted.intl === compiled.locale.intl &&
      wanted.messages === compiled.locale.messages);
  const change = (): void => {
    if (done()) return;
    const win = compiled.env.document?.defaultView;
    const again = (): void => {
      win?.addEventListener("online", change, { once: true });
    };
    if (!here && win?.navigator.onLine === false && !win.navigator.serviceWorker?.controller)
      again();
    else
      later(
        import("./locale.ts"),
        ({ changeLocale }) => {
          here = true;
          if (done()) return;
          changeLocale(compiled, kernel.isMounted ? kernel.tiptap.view : null, wanted);
          changed();
        },
        again,
      );
  };
  return (next) => {
    wanted = next;
    change();
  };
}
