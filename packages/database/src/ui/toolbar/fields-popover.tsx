import { useState } from "react";
import type { Field, View } from "../../model.ts";
import { AddButton } from "../add-button.tsx";
import { useDatabaseUI } from "../context.tsx";
import { useSlide } from "../drag/use-slide.ts";
import { FieldIcon } from "../field-icon.tsx";
import { useCoarsePointer } from "../hooks.ts";
import { Panel } from "../panel.tsx";
import { useReorderDrag } from "../use-reorder-drag.ts";

/** Height of one line, for a mouse and for a finger (the same as in database-page.css). */
const LINE = { fine: 32, coarse: 44 } as const;

const moved = <T,>(list: readonly T[], from: number, gap: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(gap > from ? gap - 1 : gap, 0, item);
  return next;
};

/**
 * Which fields the view shows, and in which order: a switch each, dragged (or Alt+Arrow) to move. A field that is
 * switched off keeps its place in the list, so it comes back where it was.
 */
export function FieldsPopover({
  anchor,
  onClose,
  view,
  onChange,
  onAdd,
}: {
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
  readonly view: View;
  readonly onChange: (next: View) => void;
  readonly onAdd: () => void;
}): React.JSX.Element {
  const { t, dir, fields, can, announce, overlayHost } = useDatabaseUI();
  const line = useCoarsePointer() ? LINE.coarse : LINE.fine;
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [order, setOrder] = useState<readonly string[]>(() => [
    ...view.visibleFields,
    ...fields.map((f) => f.id).filter((id) => !view.visibleFields.includes(id)),
  ]);
  const shown = order
    .map((id) => fields.find((f) => f.id === id))
    .filter((f): f is Field => f !== undefined);
  const save = (next: readonly string[], on: (id: string) => boolean): void => {
    setOrder(next);
    onChange({ ...view, visibleFields: next.filter(on) });
  };
  const isOn = (id: string): boolean => view.visibleFields.includes(id);
  const place = (from: number, gap: number): void => {
    const next = moved(
      shown.map((f) => f.id),
      from,
      gap,
    );
    const id = shown[from]?.id;
    if (!id || next.indexOf(id) === from) return;
    save(next, isOn);
    announce(
      t("database.column.moved", { name: shown[from]?.name ?? "", n: next.indexOf(id) + 1 }),
    );
  };
  const drag = useReorderDrag({
    body: list,
    scroller: list,
    dir,
    enabled: can("editView"),
    gapAt: ({ y }, from) => {
      const at = Math.max(0, Math.min(shown.length - 1, Math.floor(y / line)));
      return at > from ? at + 1 : at;
    },
    onDrop: place,
    overlayHost,
  });
  const lines = drag.drag ? moved(shown, drag.drag.from, drag.drag.gap) : shown;
  const lifted = drag.drag ? shown[drag.drag.from]?.id : undefined;
  useSlide(list, "fields", { placed: false, rtl: dir === "rtl" });
  return (
    <Panel anchor={anchor} dir={dir} label={t("database.fields.title")} onDismiss={onClose}>
      <div className="satrain-db-dialog satrain-db-fields">
        <ul ref={setList} className="satrain-db-fieldlist">
          {lines.map((f) => (
            <li
              key={f.id}
              className="satrain-db-fields__line"
              data-row={f.id}
              data-slide={f.id}
              data-lifted={lifted === f.id ? "" : undefined}
              onPointerDown={(e) => drag.start(shown.indexOf(f), e)}
              onClickCapture={(e) => {
                if (drag.wasDragged()) e.preventDefault();
              }}
            >
              <label className="satrain-db-check-row" data-off={isOn(f.id) ? undefined : ""}>
                <FieldIcon type={f.type} />
                <bdi>{f.name}</bdi>
                <input
                  type="checkbox"
                  aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
                  checked={isOn(f.id)}
                  disabled={isOn(f.id) && view.visibleFields.length <= 1}
                  onChange={(e) => {
                    const on = e.target.checked;
                    save(
                      shown.map((x) => x.id),
                      (id) => (id === f.id ? on : isOn(id)),
                    );
                  }}
                  onKeyDown={(e) => {
                    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
                    if (!e.altKey || by === 0) return;
                    e.preventDefault();
                    const at = shown.indexOf(f);
                    const to = at + by;
                    if (to >= 0 && to < shown.length) place(at, by > 0 ? to + 1 : to);
                  }}
                />
              </label>
            </li>
          ))}
        </ul>
        {can("editSchema") ? <AddButton label={t("database.fields.add")} onClick={onAdd} /> : null}
      </div>
    </Panel>
  );
}
