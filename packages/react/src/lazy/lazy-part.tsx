import {
  type ComponentType,
  Fragment,
  type ReactNode,
  useState,
  useSyncExternalStore,
} from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEarlyEffect } from "../hooks/use-early-effect.ts";
import { hasAllMessages } from "../i18n/has-all.ts";
import { addIcons } from "../ui/icon.tsx";

const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 60_000;

/** A part whose code cannot be loaded is missing, nothing more: a rejected import would take the editor down with it. */
async function untilLoaded<T>(load: () => Promise<T>): Promise<T> {
  for (let wait = FIRST_WAIT_MS; ; wait = Math.min(wait * 2, LONGEST_WAIT_MS)) {
    try {
      return await load();
    } catch (error) {
      if (wait === FIRST_WAIT_MS) globalThis.reportError?.(error); // the host's monitoring hears of it, once
      await new Promise((again) => setTimeout(again, wait));
    }
  }
}

const never = (): (() => void) => () => undefined;
/** `false` while rendering on the server and during hydration, `true` afterward. */
export const useClient = (): boolean =>
  useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * A component in a chunk of its own, with the words and drawings of menus and panels, which are in another: it renders
 * when both are here, so it never shows a message key or an empty button. `waiting` stands there until then.
 *
 * Not `React.lazy`: React keeps back whatever comes out of a `Suspense` for 300 ms after its fallback was drawn, so the
 * first menu, bubble or panel of a page came a third of a second after its code (EC-RCT-11). Here it is drawn in the
 * same turn in which the code arrives, and at once when it is here already.
 */
export function lazyPart<P extends object>(
  load: () => Promise<ComponentType<P>>,
): (props: P & { readonly waiting?: ReactNode }) => React.JSX.Element {
  let Part: ComponentType<P> | undefined;
  let coming: Promise<void> | undefined;
  const come = (): Promise<void> => {
    coming ??= untilLoaded(() => Promise.all([load(), import("../i18n/more.ts")])).then(
      ([Loaded, { MORE_ICONS, MORE_MESSAGES }]) => {
        addIcons(MORE_ICONS);
        Part = function LazyPart(props: P): React.JSX.Element {
          const { t } = useEditorContext().editor;
          if (!hasAllMessages(t)) t.extend(MORE_MESSAGES);
          return <Loaded {...props} />;
        };
      },
    );
    return coming;
  };
  return function WhenHere({ waiting = null, ...props }): React.JSX.Element {
    const client = useClient();
    const [, arrived] = useState(false);
    useEarlyEffect(() => {
      if (Part) return;
      let live = true;
      void come().then(() => live && arrived(true));
      return () => {
        live = false;
      };
    }, []);
    return client && Part ? <Part {...(props as unknown as P)} /> : <Fragment>{waiting}</Fragment>; // as-ok: P without `waiting`
  };
}
