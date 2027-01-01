import type { Field } from "../../model.ts";
import { ZOOMS, type Zoom } from "../../view/timeline-math.ts";
import { Choice, ChoiceField } from "../choice.tsx";
import { ColorChoice } from "../color-choice.tsx";
import { useDatabaseUI } from "../context.tsx";
import { ViewOptions } from "../view-options.tsx";

/** Props of {@link TimelineHead}. */
export interface TimelineHeadProps {
  readonly zoom: Zoom;
  readonly startField: Field;
  readonly endField: Field | undefined;
  readonly dateFields: readonly Field[];
  /** Save a view setting (`zoom`, `startField`, `endField`, `colorField`). */
  readonly onSet: (key: string, value: unknown) => void;
  readonly onToday: () => void;
}

/** The timeline's header: zoom levels, "today" and (for view editors) which date fields place the bars. */
export function TimelineHead({
  zoom,
  startField,
  endField,
  dateFields,
  onSet,
  onToday,
}: TimelineHeadProps): React.JSX.Element {
  const { t, can } = useDatabaseUI();
  return (
    <div className="satrain-db-cal-head">
      <Choice<Zoom>
        look="quiet"
        label={t("database.timeline.zoom")}
        value={zoom}
        options={ZOOMS.map((z) => ({
          id: z,
          label: t(`database.timeline.zoom.${z}` as "database.timeline.zoom.day"),
        }))}
        onChange={(z) => onSet("zoom", z)}
      />
      <span className="satrain-db-cal-title" />
      {can("editView") ? (
        <ViewOptions>
          <ChoiceField
            label={t("database.timeline.startField")}
            value={startField.id}
            options={dateFields.map((f) => ({ id: f.id, label: f.name }))}
            onChange={(id) => onSet("startField", id)}
          />
          <ChoiceField
            label={t("database.timeline.endField")}
            value={endField?.id ?? ""}
            options={[
              { id: "", label: t("database.chart.none") },
              ...dateFields.map((f) => ({ id: f.id, label: f.name })),
            ]}
            onChange={(id) => onSet("endField", id)}
          />
          <ColorChoice onSet={onSet} />
        </ViewOptions>
      ) : null}
      <button type="button" className="satrain-btn" onClick={onToday}>
        {t("database.timeline.today")}
      </button>
    </div>
  );
}
