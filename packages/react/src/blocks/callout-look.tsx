import { type BlockId, type EmojiEntry, emojiLabel, searchEmoji } from "@satrain/core";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { Icon } from "../ui/icon.tsx";
import { Popover } from "../ui/popover.tsx";

// module-state-ok: immutable
const KINDS: readonly string[] = ["info", "tip", "success", "warning", "danger", "neutral"];
/** Emoji in a row (the grid's columns, for the up and down arrows). */
const COLUMNS = 8;

/** The choice behind the sign of a callout: its kind, an emoji in place of the sign, or neither. */
export function CalloutLook({
  icon,
  onClose,
}: {
  /** The sign that was pressed. */
  readonly icon: Element;
  readonly onClose: () => void;
}): React.JSX.Element | null {
  const { editor } = useEditorContext();
  const t = (key: string): string => editor.t.tx(key);
  const box = icon.closest<HTMLElement>(".satrain-callout");
  // The block keeps its id when it is drawn again (a new kind does that), so what is pressed next still finds it.
  const [id] = useState(() => box?.dataset["id"] as BlockId); // as-ok: the editor wrote it from the block's own id
  const attrs = useEditorState(editor, (e) => {
    const ref = e.blocks.get(id);
    return ref
      ? {
          kind: ref.attrs["variant"] ?? "info",
          look: ref.attrs["iconKind"],
          icon: ref.attrs["icon"],
        }
      : null;
  });
  const [anchor, setAnchor] = useState(icon);
  const signOf = (): Element | null =>
    editor.isMounted
      ? editor.tiptap.view.dom.querySelector(
          `[data-id="${CSS.escape(id)}"] > .satrain-callout__icon`,
        )
      : null;
  const gone = attrs === null;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);
  if (!attrs) return null;
  const set = (next: Readonly<Record<string, unknown>>): void => {
    editor.blocks.update(id, { attrs: next });
    onClose();
    editor.focus();
  };
  return (
    <Popover
      open
      anchor={anchor}
      label={t("callout.look")}
      placement="bottom-start"
      onDismiss={(reason) => {
        const again = reason === "detached" ? signOf() : null;
        if (again) return setAnchor(again);
        onClose();
        if (reason === "escape") editor.focus();
      }}
    >
      <div className="satrain-look">
        <fieldset className="satrain-look__kinds" aria-label={t("callout.kinds")}>
          {KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="satrain-btn"
              data-icon-only=""
              aria-label={t(`callout.${kind}`)}
              data-tip={t(`callout.${kind}`)}
              aria-pressed={attrs.kind === kind && attrs.look === null}
              onClick={() => set({ variant: kind, iconKind: null, icon: null })}
            >
              <span className="satrain-sign" data-variant={kind} />
            </button>
          ))}
          <button
            type="button"
            className="satrain-btn"
            data-icon-only=""
            aria-label={t("callout.noIcon")}
            data-tip={t("callout.noIcon")}
            aria-pressed={attrs.look === "none"}
            onClick={() => set({ iconKind: "none", icon: null })}
          >
            <Icon name="x" />
          </button>
        </fieldset>
        <EmojiGrid
          current={attrs.look === "emoji" ? attrs.icon : null}
          onPick={(e) => set({ iconKind: "emoji", icon: e.char })}
        />
      </div>
    </Popover>
  );
}

/** A field and a grid under it: the arrows walk the grid while the words stay in the field. */
function EmojiGrid({
  current,
  onPick,
}: {
  readonly current: unknown;
  readonly onPick: (entry: EmojiEntry) => void;
}): React.JSX.Element {
  const { editor, dir } = useEditorContext();
  const t = (key: string): string => editor.t.tx(key);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const list = useMemo(() => searchEmoji(query, 400), [query]);
  const grid = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the current cell is read from the page after each move
  useEffect(() => {
    grid.current
      ?.querySelector('[data-highlighted="true"]')
      ?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.nativeEvent.isComposing) return;
    const ahead = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const back = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
    const step = { ArrowDown: COLUMNS, ArrowUp: -COLUMNS, [ahead]: 1, [back]: -1 }[e.key];
    if (e.key === "Enter") {
      const pick = list[Math.max(active, 0)];
      if (pick) onPick(pick);
    } else if (step !== undefined && (active >= 0 || step === COLUMNS)) {
      const next = active < 0 ? 0 : active + step;
      setActive(next < 0 ? -1 : Math.min(next, list.length - 1));
    } else return;
    e.preventDefault();
  };
  return (
    <>
      <input
        className="satrain-input"
        type="text"
        data-first=""
        role="combobox"
        aria-expanded="true"
        aria-controls="satrain-look-list"
        aria-activedescendant={active >= 0 ? `satrain-look-${active}` : undefined}
        aria-label={t("callout.search")}
        placeholder={t("callout.search")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(e.target.value.trim() ? 0 : -1);
        }}
        onKeyDown={onKeyDown}
      />
      <div
        ref={grid}
        id="satrain-look-list"
        role="listbox"
        aria-label={t("callout.search")}
        tabIndex={-1}
        className="satrain-look__grid"
      >
        {list.map((entry, i) => (
          <button
            key={entry.name}
            id={`satrain-look-${i}`}
            type="button"
            role="option"
            tabIndex={-1}
            className="satrain-look__cell"
            aria-selected={entry.char === current}
            data-highlighted={i === active}
            aria-label={emojiLabel(entry, editor.locale)}
            data-tip={emojiLabel(entry, editor.locale)}
            onClick={() => onPick(entry)}
          >
            {entry.char}
          </button>
        ))}
      </div>
      {list.length === 0 ? <p className="satrain-look__none">{t("callout.none")}</p> : null}
    </>
  );
}
