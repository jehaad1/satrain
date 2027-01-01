import { HEADER_FILL } from "../docx/colors.ts";
import { esc } from "../xml.ts";

/** How a cell of a sheet looks. */
export interface CellLook {
  readonly bold?: boolean;
  /** Six hex digits. */
  readonly fill?: string | undefined;
  /** Number format; `""` is General. */
  readonly code?: string;
  readonly align?: "left" | "center" | "right" | undefined;
  readonly link?: boolean;
}

/** The styles of a workbook, each written once. */
export class Styles {
  readonly #looks: string[] = [];
  readonly #fills: string[] = [];
  readonly #codes: string[] = [];

  constructor() {
    this.of({});
  }

  /** The number of a style; the same look has the same number. */
  of(look: CellLook): number {
    const fill = look.fill ? this.#place(this.#fills, look.fill) + 2 : 0;
    const format = look.code ? this.#place(this.#codes, look.code) + 164 : 0;
    const font = look.link ? 2 : look.bold ? 1 : 0;
    const side = look.align ? ` horizontal="${look.align}"` : "";
    return this.#place(
      this.#looks,
      `<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"${side}/></xf>`,
    );
  }

  #place(list: string[], value: string): number {
    const at = list.indexOf(value);
    return at >= 0 ? at : list.push(value) - 1;
  }

  /** `styleSheet` without its XML head. */
  xml(ns: string): string {
    const font = (extra: string) => `<font>${extra}<sz val="11"/><name val="Calibri"/></font>`;
    const fills = [
      '<fill><patternFill patternType="none"/></fill>',
      '<fill><patternFill patternType="gray125"/></fill>',
      ...this.#fills.map(
        (hex) =>
          `<fill><patternFill patternType="solid"><fgColor rgb="FF${hex}"/><bgColor indexed="64"/></patternFill></fill>`,
      ),
    ];
    const formats = this.#codes.map(
      (code, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(code)}"/>`,
    );
    return [
      `<styleSheet xmlns="${ns}">`,
      formats.length > 0 ? `<numFmts count="${formats.length}">${formats.join("")}</numFmts>` : "",
      `<fonts count="3">${font("")}${font("<b/>")}<font><u/><sz val="11"/><color rgb="FF2563EB"/><name val="Calibri"/></font></fonts>`,
      `<fills count="${fills.length}">${fills.join("")}</fills>`,
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      `<cellXfs count="${this.#looks.length}">${this.#looks.join("")}</cellXfs>`,
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
      "</styleSheet>",
    ].join("");
  }
}

/** Shade of a header cell without a color of its own. */
export const HEADER_LOOK: CellLook = { bold: true, fill: HEADER_FILL };
