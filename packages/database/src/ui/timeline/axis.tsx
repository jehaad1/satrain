import { type periodsFor, type Scale, type ticksFor, xOf } from "../../view/timeline-math.ts";

/** The head of the timeline: the days (or hours, months) under the name of their month (or day, year). */
export function TimelineAxis({
  scale,
  ticks,
  periods,
  titles,
  height,
}: {
  readonly scale: Scale;
  readonly ticks: ReturnType<typeof ticksFor>;
  readonly periods: ReturnType<typeof periodsFor>;
  /** Width of the names of the rows, px. */
  readonly titles: number;
  readonly height: number;
}): React.JSX.Element {
  return (
    <div className="satrain-db-tl-axis" style={{ blockSize: height }} aria-hidden="true">
      <div className="satrain-db-tl-corner" style={{ inlineSize: titles }} />
      {ticks.map((tk) => (
        <span
          key={tk.ms}
          className="satrain-db-tl-tick"
          data-major={tk.major && periods.length === 0 ? "" : undefined}
          data-under={periods.length > 0 ? "" : undefined}
          style={{ insetInlineStart: titles + xOf(scale, tk.ms) }}
        >
          {tk.label}
        </span>
      ))}
      {periods.map((p) => (
        <span
          key={p.from}
          className="satrain-db-tl-period"
          style={{
            insetInlineStart: titles + xOf(scale, p.from),
            inlineSize: xOf(scale, p.to) - xOf(scale, p.from),
          }}
        >
          <span style={{ insetInlineStart: titles }}>{p.label}</span>
        </span>
      ))}
    </div>
  );
}
