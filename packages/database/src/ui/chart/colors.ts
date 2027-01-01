import type { ColorToken, Field } from "../../model.ts";
import type { ChartConfig, ChartData } from "../../view/chart-math.ts";

const COLORS: readonly ColorToken[] = [
  "blue",
  "green",
  "purple",
  "pink",
  "yellow",
  "red",
  "teal",
  "indigo",
  "magenta",
  "sky",
  "gray",
];
const nth = (i: number): ColorToken => COLORS[i % COLORS.length] ?? "blue";

/** Which color each part of a chart has. */
export interface ChartColors {
  readonly series: (i: number) => ColorToken;
  readonly category: (i: number) => ColorToken;
}

/**
 * The colors people gave the options that a chart is split by, or `other` when the field has none or two of the options
 * shown share one (they could not be told apart).
 */
function optionColors(
  field: Field | undefined,
  parts: readonly { readonly key: string }[],
  other: (i: number) => ColorToken,
): (i: number) => ColorToken {
  if (field?.type !== "select" && field?.type !== "multiSelect") return other;
  const own = parts.map((c) => field.options.find((o) => o.id === c.key)?.color ?? "gray");
  return new Set(own).size === own.length ? (i) => own[i] ?? "gray" : other;
}

/** The colors of a chart: those of the options where it can, else the palette in order. */
export function chartColors(
  config: Pick<ChartConfig, "kind" | "x" | "series">,
  fields: readonly Field[],
  data: Pick<ChartData, "categories" | "series">,
): ChartColors {
  const slices = config.kind === "pie" || config.kind === "donut";
  const field = (id: string | null | undefined): Field | undefined =>
    fields.find((f) => f.id === id);
  return {
    series: optionColors(field(config.series), data.series, nth),
    // Bars of one series differ in color only where the options themselves do.
    category: optionColors(field(config.x), data.categories, slices ? nth : () => "blue"),
  };
}
