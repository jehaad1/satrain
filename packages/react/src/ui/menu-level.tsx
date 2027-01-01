import {
  Fragment,
  type KeyboardEvent,
  type MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { rectOf } from "../geometry/rect.ts";
import { useEarlyEffect } from "../hooks/use-early-effect.ts";
import { Icon } from "./icon.tsx";
import type { MenuEntry, MenuProps } from "./menu.tsx";
import { MenuFlyout } from "./menu-flyout.tsx";
import {
  type Focusable,
  focusables,
  headsFor,
  type Point,
  swatchLines,
  swatchRows,
} from "./menu-rows.ts";
import { SwatchRow } from "./swatch-row.tsx";

/** The row that leads back from a level down. */
const BACK = "menu-back";
/** A pointer that only passes a row opens nothing. */
const OPEN_MS = 70;
/** On the way to the open list the pointer may cross other rows; resting on one of them means that row. */
const REST_MS = 260;

/** Props of {@link MenuLevel}. */
export interface MenuLevelProps {
  readonly items: readonly MenuEntry[];
  readonly label: string | undefined;
  readonly itemRole: MenuProps["itemRole"];
  readonly onSelect: (id: string) => void;
  /** The keys are for this list; else it was opened by a pointer that has not come to it yet. */
  readonly entered: boolean;
  /** The pointer or the keys came to this list. */
  readonly onEnter?: () => void;
  /** Leave for the level above (the arrow back). */
  readonly onLeave?: () => void;
  /** On a phone a level takes the place of the one above: the row that leads back, and the row it was opened from. */
  readonly back?: { readonly label: string; readonly name: string };
  readonly cameFrom?: string | null;
  /** Go a level down in place; without it the level opens beside its row. */
  readonly onDeeper?: (id: string) => void;
}

/**
 * One list of a menu: its rows, its keys, and the list that stands open beside one of its rows. The pointer opens and
 * closes that list by itself (BH-MNU: a short rest opens it, a path toward it is not taken for a choice on the way).
 */
export function MenuLevel(props: MenuLevelProps): React.JSX.Element {
  const { items, label, itemRole, onSelect, entered, onEnter, onLeave, back, onDeeper } = props;
  const flat = useMemo(
    () => [
      ...(back ? [{ id: BACK, label: "", disabled: false, checked: false }] : []),
      ...focusables(items),
    ],
    [back, items],
  );
  const start = (): number =>
    Math.max(
      back ? 1 : 0,
      itemRole === "menuitem" ? 0 : flat.findIndex((i) => i.checked),
      flat.findIndex((i) => i.id === props.cameFrom),
    );
  // Before the level is drawn: a frame later the mark would be seen on one row and then on another (EC-OVL-24).
  const [active, setActive] = useState(() => (entered ? start() : -1));
  /** The row whose list is open beside it, and whether the keys went into that list. */
  const [sub, setSub] = useState<{ readonly id: string; readonly entered: boolean } | null>(null);
  const typed = useRef({ text: "", at: 0 });
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const list = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef<Point | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEarlyEffect(() => {
    if (entered && active < 0) setActive(start());
  }, [entered]);
  // A long list follows the keys (the marked row is read from the page after each move), and opens at the choice made.
  useEarlyEffect(() => {
    container
      ?.querySelector(active < 0 ? '[aria-checked="true"]' : '[data-highlighted="true"]')
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [container, active]);
  // The container exists only once the overlay is portalled; focus it then (not before).
  const wantsKeys = entered && !sub?.entered;
  useEarlyEffect(() => {
    if (wantsKeys && container && !container.matches(":focus"))
      container.focus({ preventScroll: true });
  }, [container, wantsKeys]);

  const openItem = items.find((e) => !("kind" in e) && e.id === sub?.id);
  const open = openItem && !("kind" in openItem) && openItem.children ? openItem : null;
  const shut = (): void => {
    clearTimeout(timer.current);
    setSub(null);
  };
  /** Mark a row and show its list, if it has one. */
  const settle = (i: number): void => {
    const row = flat[i];
    setActive(i);
    setSub((s) =>
      onDeeper || !row?.deeper || row.disabled
        ? null
        : s?.id === row.id
          ? s
          : { id: row.id, entered: false },
    );
  };
  const point = (i: number, e?: MouseEvent): void => {
    onEnter?.();
    const at = e ? { x: e.clientX, y: e.clientY } : null;
    const row = flat[i];
    if (sub && row?.id === sub.id) {
      // Back on the row, or resting on it: the keys are here again.
      clearTimeout(timer.current);
      last.current = at;
      if (sub.entered) setSub({ id: sub.id, entered: false });
      if (active !== i) setActive(i);
      return;
    }
    if (sub && at && last.current && list.current) {
      if (headsFor(last.current, at, rectOf(list.current))) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => settle(i), REST_MS);
        return;
      }
    }
    if (active === i && !sub) {
      if (!row?.deeper) return;
    } else clearTimeout(timer.current);
    last.current = at;
    setActive(i);
    if (sub?.entered) setSub(null);
    if (row?.deeper && !onDeeper) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => settle(i), OPEN_MS);
    } else if (sub) shut();
  };

  const choose = (item: Focusable | undefined, keys: boolean): void => {
    if (!item || item.disabled) return;
    if (item.id === BACK) onLeave?.();
    else if (!item.deeper) onSelect(item.id);
    else if (onDeeper) onDeeper(item.id);
    else {
      clearTimeout(timer.current);
      setActive(flat.indexOf(item));
      setSub({ id: item.id, entered: keys });
    }
  };
  const enabled = (i: number): boolean => !flat[i]?.disabled;
  const move = (from: number, dir: 1 | -1): number => {
    const at = from < 0 && dir < 0 ? 0 : from;
    for (let n = 1; n <= flat.length; n++) {
      const i = (at + dir * n + flat.length * n) % flat.length;
      if (enabled(i)) return i;
    }
    return from;
  };
  // Colors stand in lines: the arrows along them go from one to the next, the others to the line above or below.
  const rows = swatchRows(items, flat);
  const lines = swatchLines(rows);
  const vertical = (from: number, dir: 1 | -1): number => {
    const line = lines.find((r) => r.includes(from));
    const edge = line ? (dir > 0 ? line[line.length - 1] : line[0]) : from;
    const to = move(edge ?? from, dir);
    const into = lines.find((r) => r.includes(to));
    if (!into) return to;
    if (line) return into[Math.min(line.indexOf(from), into.length - 1)] ?? to;
    return rows.find((r) => r.includes(to))?.find((i) => flat[i]?.checked) ?? into[0] ?? to;
  };
  const go = (i: number): void => {
    shut();
    setActive(i);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === "ArrowDown") go(vertical(active, 1));
    else if (e.key === "ArrowUp") go(vertical(active, -1));
    else if (e.key === "Home") go(flat.findIndex((_, i) => enabled(i)));
    else if (e.key === "End") go(flat.findLastIndex((_, i) => enabled(i)));
    else if (e.key === "Enter" || e.key === " ") choose(flat[active], true);
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      const row = rows.find((r) => r.includes(active));
      const at = row ? row.indexOf(active) + ((e.key === "ArrowRight") !== rtl ? 1 : -1) : 0;
      // From the first color the arrow back leaves the level, as it does from any other row.
      if (row && (at >= 0 || !onLeave)) {
        setActive(row[(at + row.length) % row.length] ?? active);
      } else if ((e.key === "ArrowRight") !== rtl) {
        if (flat[active]?.deeper) choose(flat[active], true);
      } else onLeave?.();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const now = Date.now();
      const text = (now - typed.current.at > 700 ? "" : typed.current.text) + e.key.toLowerCase();
      typed.current = { text, at: now };
      const hit = flat.findIndex((i) => !i.disabled && i.label.toLowerCase().startsWith(text));
      if (hit >= 0) go(hit);
    } else return;
    e.preventDefault();
  };

  const leaveSub = (): void => {
    shut();
    if (open) setActive(flat.findIndex((f) => f.id === open.id));
  };
  const index = new Map(flat.map((f, i) => [f.id, i]));
  const activeId = flat[active]?.id;
  return (
    <Fragment>
      <div
        ref={setContainer}
        role="menu"
        {...(label ? { "aria-label": label } : {})}
        // 0, not -1: a long menu scrolls, and a scrollable region must be reachable from the keyboard (axe).
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-activedescendant={activeId ? `satrain-menu-${activeId}` : undefined}
        style={{ outline: "none" }}
      >
        {back ? (
          <button
            id={`satrain-menu-${BACK}`}
            type="button"
            tabIndex={-1}
            role="menuitem"
            aria-label={`${back.label}, ${back.name}`}
            className="satrain-menu-item satrain-menu-back"
            data-highlighted={active === 0}
            onMouseMove={() => point(0)}
            onClick={onLeave}
          >
            <Icon name="chevron-left" mirror />
            <span className="satrain-menu-label">{back.name}</span>
          </button>
        ) : null}
        {items.map((entry) => {
          if ("kind" in entry) {
            if (entry.kind === "heading") {
              return (
                <div key={entry.id} className="satrain-menu-heading" role="presentation">
                  {entry.label}
                </div>
              );
            }
            if (entry.kind === "separator")
              return <hr key={entry.id} className="satrain-menu-separator" />;
            return (
              <SwatchRow
                key={entry.id}
                row={entry}
                active={activeId}
                onPoint={(id) => point(index.get(id) ?? 0)}
                onSelect={onSelect}
              />
            );
          }
          const i = index.get(entry.id) ?? 0;
          const deeper = entry.children !== undefined;
          const known = entry.checked !== undefined;
          const role =
            deeper || (itemRole !== "menuitemradio" && !known)
              ? "menuitem"
              : itemRole === "menuitem"
                ? "menuitemcheckbox"
                : "menuitemradio";
          return (
            <button
              key={entry.id}
              id={`satrain-menu-${entry.id}`}
              type="button"
              tabIndex={-1}
              role={role}
              {...(role === "menuitem" ? {} : { "aria-checked": entry.checked ?? false })}
              {...(deeper ? { "aria-haspopup": "menu", "aria-expanded": open === entry } : {})}
              aria-disabled={entry.disabled || undefined}
              className="satrain-menu-item"
              data-highlighted={i === active}
              data-danger={entry.danger ? "" : undefined}
              onMouseMove={(e) => point(i, e)}
              // A press without a pointer (a screen reader) goes into the list, as Enter does.
              onClick={(e) => choose(flat[i], e.detail === 0)}
            >
              {entry.icon}
              <span className="satrain-menu-label" dir="auto" data-font={entry.font}>
                {entry.label}
              </span>
              {/* Keys read left to right in every language (⌘D, never D⌘). */}
              {entry.hint ? (
                <span className="satrain-menu-hint" dir="ltr">
                  {entry.hint}
                </span>
              ) : null}
              {entry.checked ? <Icon name="check" /> : null}
              {deeper ? <Icon name="chevron-right" mirror /> : null}
            </button>
          );
        })}
      </div>
      {open?.children && container && sub ? (
        <MenuFlyout
          key={open.id}
          from={container}
          rowId={`satrain-menu-${open.id}`}
          boxRef={list}
          onClose={leaveSub}
        >
          <MenuLevel
            items={open.children}
            label={open.label}
            itemRole={itemRole}
            onSelect={onSelect}
            entered={entered && sub.entered}
            onEnter={() => {
              clearTimeout(timer.current);
              onEnter?.();
              setActive(index.get(open.id) ?? 0);
              if (!sub.entered) setSub({ id: open.id, entered: true });
            }}
            onLeave={leaveSub}
          />
        </MenuFlyout>
      ) : null}
    </Fragment>
  );
}
