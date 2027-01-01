import {
  type PresenceUser,
  presenceColors,
  type SatrainEditor,
  type SyncStatus,
} from "@satrain/core";
import { useEffect, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { withAllMessages } from "../i18n/all-messages.ts";
import { CLOUD } from "./cloud-icon.ts";
import { useFaces, useSyncStatus } from "./sync-status.tsx";
import { Tooltip } from "./tooltip.tsx";

type State = Exclude<SyncStatus, "idle">;

const stateOf = (status: SyncStatus, pending: number): State => {
  if (status !== "idle" && status !== "synced" && status !== "syncing") return status;
  return status === "syncing" || pending > 0 ? "syncing" : "synced";
};

/** How long a state must last before it is shown, ms: a save on a good line is over before anybody could read it. */
const WAIT: Readonly<Record<State, number>> = {
  synced: 300,
  syncing: 700,
  connecting: 900,
  offline: 1500,
  error: 0,
};

/** The state without its flicker. The first one is shown at once. */
function useCalm(state: State): State {
  const [shown, setShown] = useState(state);
  useEffect(() => {
    if (state === shown) return;
    const timer = setTimeout(() => setShown(state), WAIT[state]);
    return () => clearTimeout(timer);
  }, [state, shown]);
  return shown;
}

const SIGN: Readonly<Record<State, string>> = {
  synced: "M9.3 13.6l2 2 3.6-3.8",
  syncing: "M12 16.2v-4.6M9.9 13.4l2.1-2 2.1 2",
  connecting: "M9 14h.01M12 14h.01M15 14h.01",
  offline: "M5 4.5l14 15",
  error: "M12 11v2.6M12 16h.01",
};

/**
 * "Saved", "Saving…", "Offline" and what to do about it. It speaks up only when it matters, and never says "Saved"
 * before the change has arrived. Nothing for an editor without a sync adapter.
 * @example
 * ```tsx
 * import { SyncStatusIndicator } from "@satrain/react";
 *
 * export const Header = () => <header><SyncStatusIndicator /></header>;
 * ```
 */
export function SyncStatusIndicator(): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const now = useSyncStatus(editor);
  const state = useCalm(now ? stateOf(now.status, now.pending) : "synced");
  if (!now) return null;
  const { t } = withAllMessages(editor.t);
  const label = {
    synced: t("sync.synced"),
    syncing: t("sync.syncing"),
    connecting: t("sync.connecting"),
    offline: t("sync.offline"),
    error: t("sync.error"),
  }[state];
  const hint =
    state === "offline"
      ? t("sync.offlineHint")
      : state === "error"
        ? t(editor.sync?.keeps?.getSnapshot() === false ? "sync.storageHint" : "sync.errorHint")
        : now.pending > 0
          ? t("sync.pending", { count: now.pending })
          : null;
  const retry = retryOf(editor);
  return (
    <div className="satrain-sync" role="status" aria-live="polite" data-state={state}>
      <Tooltip label={hint ?? label}>
        <span className="satrain-sync__state">
          <svg className="satrain-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={CLOUD} />
            <path key={state} className="satrain-sync__sign" d={SIGN[state]} />
          </svg>
          <span key={label} className="satrain-sync__label">
            {label}
          </span>
        </span>
      </Tooltip>
      {retry && !now.locked && (state === "offline" || state === "error") ? (
        <button type="button" className="satrain-sync__retry" onClick={retry}>
          {t("sync.retry")}
        </button>
      ) : null}
      {now.locked ? <span className="satrain-sync__locked">{t("sync.readOnly")}</span> : null}
    </div>
  );
}

/** Adapters that can try again on request have `retryNow`. */
function retryOf(editor: SatrainEditor): (() => void) | null {
  const sync = editor.sync as { retryNow?: () => void } | undefined; // as-ok: optional member of some adapters
  return sync?.retryNow ? () => sync.retryNow?.() : null;
}

/** The first letter as people read it, also when it is made of several characters. */
const initialOf = (name: string): string =>
  [
    ...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name.trim()),
  ][0]?.segment.toLocaleUpperCase() ?? "?";

/** Props of {@link People}. */
export interface PeopleProps {
  /** How many faces before "+3" (default 4). */
  readonly max?: number;
}

/**
 * The faces of the other people here. Press one to go to where that person is.
 * @example
 * ```tsx
 * import { People } from "@satrain/react";
 *
 * export const Header = () => <header><People /></header>;
 * ```
 */
export function People({ max = 4 }: PeopleProps): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const people = useFaces(editor);
  const faces = useLingering(people);
  if (faces.length === 0) return null;
  const { t } = withAllMessages(editor.t);
  const shown = faces.slice(0, people.length > max ? max - 1 : max);
  const rest = people.length - shown.filter((f) => !f.gone).length;
  return (
    <ul className="satrain-people" aria-label={t("people.here")}>
      {shown.map(({ person, gone }) => (
        <li key={person.id} data-gone={gone ? "" : undefined}>
          <Tooltip label={person.name}>
            <button
              type="button"
              className="satrain-people__face"
              aria-label={t("people.goTo", { name: person.name })}
              aria-disabled={person.selection ? undefined : true}
              data-away={person.selection ? undefined : ""}
              style={faceStyle(person)}
              onClick={() => goTo(editor, person)}
            >
              {person.avatarUrl ? <img src={person.avatarUrl} alt="" /> : initialOf(person.name)}
            </button>
          </Tooltip>
        </li>
      ))}
      {rest > 0 ? (
        <li>
          <Tooltip
            label={people
              .slice(-rest)
              .map((p) => p.name)
              .join(", ")}
          >
            <span className="satrain-people__face" data-rest="">
              <span aria-hidden="true">+{rest}</span>
              <span className="satrain-sr-only">{t("people.more", { count: rest })}</span>
            </span>
          </Tooltip>
        </li>
      ) : null}
    </ul>
  );
}

function faceStyle(person: PresenceUser): React.CSSProperties {
  const colors = presenceColors(person.color);
  // As tokens: the style sheet makes the face of somebody who is not in the text softer.
  return colors
    ? {
        ["--satrain-presence-color" as string]: colors.color, // as-ok: a CSS custom property
        ["--satrain-presence-ink" as string]: colors.ink, // as-ok: a CSS custom property
      }
    : {};
}

/** Who leaves stays for as long as it takes to fade. */
function useLingering(
  people: readonly PresenceUser[],
): readonly { readonly person: PresenceUser; readonly gone: boolean }[] {
  const [kept, setKept] = useState(people);
  const latest = useRef(people);
  latest.current = people;
  useEffect(() => {
    setKept((before) => [
      ...before.map((b) => people.find((p) => p.id === b.id) ?? b),
      ...people.filter((p) => !before.some((b) => b.id === p.id)),
    ]);
    const timer = setTimeout(() => setKept(latest.current), 220);
    return () => clearTimeout(timer);
  }, [people]);
  return kept.map((person) => ({ person, gone: !people.some((p) => p.id === person.id) }));
}

/** Bring the person's caret to the middle of the page and let their name show. My own caret stays where it is. */
function goTo(editor: SatrainEditor, person: PresenceUser): void {
  const { view, state } = editor.tiptap;
  const caret = view.dom.parentElement?.querySelector<HTMLElement>(
    `.satrain-presence-caret[data-user="${CSS.escape(person.id)}"]`,
  );
  const pos = Number(caret?.dataset["pos"] ?? Number.NaN);
  if (!caret || !(pos <= state.doc.content.size)) return;
  const { node } = view.domAtPos(pos);
  const el = node instanceof Element ? node : node.parentElement;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el?.scrollIntoView({ block: "center", inline: "nearest", behavior: calm ? "auto" : "smooth" });
  caret.dataset["found"] = "";
  setTimeout(() => delete caret.dataset["found"], 2600);
}

/** Props of {@link Together}. */
export interface TogetherProps {
  /** Say also if everything is saved (default `true`). */
  readonly status?: boolean;
}

/**
 * Who is here and if everything is saved, in one row: what `<Editor sync>` shows above the text.
 * @example
 * ```tsx
 * import { Together } from "@satrain/react";
 *
 * export const Header = () => <header><Together /></header>;
 * ```
 */
export function Together({ status = true }: TogetherProps): React.JSX.Element {
  return (
    <div className="satrain-together">
      <People />
      {status ? <SyncStatusIndicator /> : null}
    </div>
  );
}
