/** OKLCH → sRGB color maths, WCAG contrast, and the generated, contrast-gated Satrain palette. */

export type RGB = readonly [number, number, number];

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** OKLCH → linear sRGB (may be out of gamut). */
function oklchToLinear(l: number, c: number, hDeg: number): RGB {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
}

const encode = (v: number): number => {
  const c = clamp01(v);
  return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
};

/** OKLCH → sRGB 0..255, reducing chroma until the color is in gamut. */
export function oklch(l: number, c: number, h: number): RGB {
  let chroma = c;
  for (let i = 0; i < 40; i++) {
    const lin = oklchToLinear(l, chroma, h);
    if (lin.every((v) => v >= -0.0005 && v <= 1.0005)) {
      return [
        Math.round(encode(lin[0]) * 255),
        Math.round(encode(lin[1]) * 255),
        Math.round(encode(lin[2]) * 255),
      ];
    }
    chroma *= 0.94;
  }
  const g = Math.round(encode(l) * 255);
  return [g, g, g];
}

/** `#rrggbb`. */
export function hex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** Parse `#rrggbb`. */
export function fromHex(value: string): RGB {
  const v = value.replace("#", "");
  return [
    Number.parseInt(v.slice(0, 2), 16),
    Number.parseInt(v.slice(2, 4), 16),
    Number.parseInt(v.slice(4, 6), 16),
  ];
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: RGB): number {
  const f = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** WCAG contrast ratio (1..21). */
export function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** The content hues, in the order of the rainbow. */
export const HUES = [
  "gray",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "sky",
  "blue",
  "indigo",
  "purple",
  "magenta",
  "pink",
] as const;
export type Hue = (typeof HUES)[number];

/**
 * One content hue's tone in one mode, in OKLCH: the tint (`bg`) and the text color (`fg`) each have lightness `l`, chroma
 * `c` and hue `h`. The hues stand 25 to 40 degrees apart and share one lightness and nearly one chroma, so a row of them
 * runs from one to the next without a loud or a dull one. A tint is a breath of color on the page: light at L .953 to
 * .968, dark at L .298 to .31, chroma no higher than .025 in light (yellow .042) and .045 in the dark. In the dark the
 * warm tints are nearly gray (orange and yellow .003, red .022): with more they turn maroon, brown and olive, and the
 * text and icon on them carry the color. A text color is clear enough to be named at a glance: dull reds and oranges
 * read as maroon and brown, so in light they keep chroma .16 and more. A marker (`mark`) is a pen on paper: a clear,
 * light color with dark ink on it in both themes, since every dark warm color is a brown or an olive (yellow and orange
 * stay lightest: below L .88 they turn khaki and tan). Orange leans to amber in its tint (a peach page is nobody's
 * wish), dark yellow to gold (greener is olive), and `brown`, which old documents may hold, is a warm stone gray.
 */
export interface Tone {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}
interface HueTones {
  readonly bg: Tone;
  readonly fg: Tone;
}

/** The marker of each hue, `[chroma, hue]`, at the lightness of its theme; the dark one, less light, takes more chroma. */
const MARKS: Readonly<Record<Hue, readonly [c: number, h: number]>> = {
  gray: [0.006, 265],
  brown: [0.008, 75],
  red: [0.052, 20],
  orange: [0.062, 74],
  yellow: [0.088, 100],
  green: [0.054, 155],
  teal: [0.047, 188],
  sky: [0.049, 216],
  blue: [0.05, 253],
  indigo: [0.044, 278],
  purple: [0.05, 305],
  magenta: [0.056, 326],
  pink: [0.052, 352],
};
const MARK_CHROMA = {
  light: { yellow: 1, orange: 1, other: 1 },
  dark: { yellow: 1, orange: 1.1, other: 1.24 },
};
const MARK_L = {
  light: { yellow: 0.955, orange: 0.932, other: 0.925 },
  dark: { yellow: 0.92, orange: 0.89, other: 0.84 },
};

/** The tone table. The text lightness is a starting point: `solveFg` only moves it if a contrast gate would fail. */
export const TONES: Readonly<Record<"light" | "dark", Readonly<Record<Hue, HueTones>>>> = {
  light: {
    gray: { bg: { l: 0.955, c: 0.003, h: 265 }, fg: { l: 0.52, c: 0.01, h: 265 } },
    brown: { bg: { l: 0.95, c: 0.007, h: 75 }, fg: { l: 0.52, c: 0.02, h: 60 } },
    red: { bg: { l: 0.957, c: 0.021, h: 20 }, fg: { l: 0.58, c: 0.185, h: 24 } },
    orange: { bg: { l: 0.962, c: 0.024, h: 76 }, fg: { l: 0.6, c: 0.165, h: 45 } },
    yellow: { bg: { l: 0.968, c: 0.042, h: 98 }, fg: { l: 0.56, c: 0.13, h: 78 } },
    green: { bg: { l: 0.957, c: 0.024, h: 157 }, fg: { l: 0.55, c: 0.118, h: 156 } },
    teal: { bg: { l: 0.957, c: 0.021, h: 190 }, fg: { l: 0.55, c: 0.095, h: 192 } },
    sky: { bg: { l: 0.96, c: 0.024, h: 218 }, fg: { l: 0.55, c: 0.118, h: 236 } },
    blue: { bg: { l: 0.952, c: 0.0245, h: 256 }, fg: { l: 0.55, c: 0.17, h: 256 } },
    indigo: { bg: { l: 0.952, c: 0.0245, h: 284 }, fg: { l: 0.55, c: 0.18, h: 278 } },
    purple: { bg: { l: 0.953, c: 0.025, h: 304 }, fg: { l: 0.55, c: 0.18, h: 301 } },
    magenta: { bg: { l: 0.955, c: 0.025, h: 325 }, fg: { l: 0.57, c: 0.19, h: 326 } },
    pink: { bg: { l: 0.956, c: 0.024, h: 350 }, fg: { l: 0.58, c: 0.19, h: 355 } },
  },
  dark: {
    gray: { bg: { l: 0.3, c: 0.004, h: 265 }, fg: { l: 0.78, c: 0.008, h: 265 } },
    brown: { bg: { l: 0.3, c: 0.007, h: 70 }, fg: { l: 0.78, c: 0.018, h: 70 } },
    red: { bg: { l: 0.305, c: 0.022, h: 8 }, fg: { l: 0.78, c: 0.112, h: 20 } },
    orange: { bg: { l: 0.305, c: 0.003, h: 60 }, fg: { l: 0.8, c: 0.112, h: 58 } },
    yellow: { bg: { l: 0.31, c: 0.003, h: 80 }, fg: { l: 0.85, c: 0.12, h: 90 } },
    green: { bg: { l: 0.298, c: 0.026, h: 160 }, fg: { l: 0.8, c: 0.112, h: 157 } },
    teal: { bg: { l: 0.298, c: 0.026, h: 192 }, fg: { l: 0.8, c: 0.104, h: 190 } },
    sky: { bg: { l: 0.298, c: 0.032, h: 232 }, fg: { l: 0.79, c: 0.103, h: 230 } },
    blue: { bg: { l: 0.298, c: 0.042, h: 255 }, fg: { l: 0.78, c: 0.108, h: 253 } },
    indigo: { bg: { l: 0.298, c: 0.045, h: 278 }, fg: { l: 0.78, c: 0.108, h: 279 } },
    purple: { bg: { l: 0.298, c: 0.042, h: 302 }, fg: { l: 0.78, c: 0.112, h: 303 } },
    magenta: { bg: { l: 0.3, c: 0.034, h: 328 }, fg: { l: 0.78, c: 0.118, h: 328 } },
    pink: { bg: { l: 0.302, c: 0.028, h: 350 }, fg: { l: 0.78, c: 0.115, h: 354 } },
  },
};

/** sRGB 0..255 to OKLCH (through OKLab). Chroma is exact for in-gamut colors. */
export function toOklch([r, g, b]: RGB): Tone {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)] as const;
  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const h = (Math.atan2(bb, a) * 180) / Math.PI;
  return { l: L, c: Math.hypot(a, bb), h: h < 0 ? h + 360 : h };
}

/** One theme's surfaces and neutrals. */
export interface Neutrals {
  readonly bg: string;
  readonly bgSubtle: string;
  readonly bgMuted: string;
  readonly bgElevated: string;
  readonly fg: string;
  readonly fgMuted: string;
  readonly fgSubtle: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSubtle: string;
  readonly fgOnAccent: string;
}

interface Theme {
  readonly neutrals: Neutrals;
  /** The ink on a marker: the page's own in light, near black in the dark. */
  readonly markInk: string;
  readonly hues: Readonly<Record<Hue, { fg: string; bg: string; mark: string }>>;
}

/** Generated palette for both themes. */
export interface Palette {
  readonly light: Theme;
  readonly dark: Theme;
}

/** Find the lightness (searching toward `direction`) at which `fg` reaches `target` against every backdrop. */
function solveFg(
  h: number,
  c: number,
  startL: number,
  direction: 1 | -1,
  backdrops: readonly RGB[],
  target: number,
): RGB {
  let l = startL;
  for (let i = 0; i < 80; i++) {
    const color = oklch(l, c, h);
    if (backdrops.every((b) => contrast(color, b) >= target)) return color;
    l += direction * 0.01;
  }
  return oklch(l, c, h);
}

function theme(mode: "light" | "dark"): Palette["light"] {
  const light = mode === "light";
  const bg: RGB = light ? [255, 255, 255] : oklch(0.205, 0.003, 265);
  const subtle: RGB = light ? oklch(0.98, 0.002, 265) : oklch(0.235, 0.004, 265);
  const muted: RGB = light ? oklch(0.96, 0.003, 265) : oklch(0.275, 0.005, 265);
  const fg = light ? oklch(0.24, 0.008, 265) : oklch(0.94, 0.003, 265);
  const fgMuted = solveFg(265, 0.012, light ? 0.5 : 0.75, light ? -1 : 1, [bg, muted], 6.5);
  const fgSubtle = solveFg(265, 0.01, light ? 0.58 : 0.65, light ? -1 : 1, [bg, muted], 4.55);
  const border = light ? oklch(0.925, 0.003, 265) : oklch(0.325, 0.005, 265);
  const borderStrong = solveFg(265, 0.008, light ? 0.68 : 0.5, light ? -1 : 1, [bg], 3.05);
  const accentHover = light ? oklch(0.48, 0.19, 259) : oklch(0.8, 0.11, 255);
  const accentSubtle = light ? oklch(0.955, 0.022, 255) : oklch(0.31, 0.055, 258);
  const accent = solveFg(258, 0.19, light ? 0.56 : 0.74, light ? -1 : 1, [bg, muted], 4.6);
  const hues = {} as Record<Hue, { fg: string; bg: string; mark: string }>;
  for (const hue of HUES) {
    const tone = TONES[mode][hue];
    const tint = oklch(tone.bg.l, tone.bg.c, tone.bg.h);
    const text = solveFg(tone.fg.h, tone.fg.c, tone.fg.l, light ? -1 : 1, [bg, tint, subtle], 4.6);
    const pen = hue === "yellow" || hue === "orange" ? hue : "other";
    const mark = oklch(MARK_L[mode][pen], MARKS[hue][0] * MARK_CHROMA[mode][pen], MARKS[hue][1]);
    hues[hue] = { fg: hex(text), bg: hex(tint), mark: hex(mark) };
  }
  return {
    neutrals: {
      bg: hex(bg),
      bgSubtle: hex(subtle),
      bgMuted: hex(muted),
      bgElevated: light ? "#ffffff" : hex(oklch(0.255, 0.004, 265)),
      fg: hex(fg),
      fgMuted: hex(fgMuted),
      fgSubtle: hex(fgSubtle),
      border: hex(border),
      borderStrong: hex(borderStrong),
      accent: hex(accent),
      accentHover: hex(accentHover),
      accentSubtle: hex(accentSubtle),
      fgOnAccent: light ? "#ffffff" : "#101014",
    },
    markInk: light ? hex(fg) : "#101014",
    hues,
  };
}

/** Generate the palette (pure; deterministic). */
export function generatePalette(): Palette {
  return { light: theme("light"), dark: theme("dark") };
}

/** A failed contrast requirement. */
export interface ContrastFailure {
  readonly theme: "light" | "dark";
  readonly pair: string;
  readonly ratio: number;
  readonly required: number;
}

/** The gate: hue text ≥ 4.5 on page and on its own tint; default fg ≥ 7 on every tint; accent ≥ 4.5; borders ≥ 3 where they delimit controls. */
export function contrastGate(palette: Palette): ContrastFailure[] {
  const failures: ContrastFailure[] = [];
  const check = (
    themeName: "light" | "dark",
    pair: string,
    a: string,
    b: string,
    required: number,
  ): void => {
    const ratio = contrast(fromHex(a), fromHex(b));
    if (ratio < required)
      failures.push({ theme: themeName, pair, ratio: Math.round(ratio * 100) / 100, required });
  };
  for (const name of ["light", "dark"] as const) {
    const { neutrals: n, hues } = palette[name];
    check(name, "fg/bg", n.fg, n.bg, 7);
    check(name, "fgMuted/bg", n.fgMuted, n.bg, 4.5);
    check(name, "fgSubtle/bg", n.fgSubtle, n.bg, 4.5);
    check(name, "accent/bg (links)", n.accent, n.bg, 4.5);
    check(name, "fgOnAccent/accent (buttons)", n.fgOnAccent, n.accent, 4.5);
    check(name, "borderStrong/bg (control borders)", n.borderStrong, n.bg, 3);
    for (const hue of HUES) {
      const h = hues[hue];
      check(name, `${hue}.fg/bg`, h.fg, n.bg, 4.5);
      check(name, `${hue}.fg/${hue}.bg`, h.fg, h.bg, 4.5);
      check(name, `fg/${hue}.bg`, n.fg, h.bg, 7);
      check(name, `markInk/${hue}.mark`, palette[name].markInk, h.mark, 7);
    }
  }
  return failures;
}

const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Render the palette as CSS custom properties inside `@layer satrain.tokens`. */
export function renderPaletteCss(palette: Palette): string {
  const block = (selector: string, p: Palette["light"]): string => {
    const lines: string[] = [];
    for (const [k, v] of Object.entries(p.neutrals)) lines.push(`    --satrain-${kebab(k)}: ${v};`);
    for (const hue of HUES) {
      lines.push(`    --satrain-${hue}-fg: ${p.hues[hue].fg};`);
      lines.push(`    --satrain-${hue}-bg: ${p.hues[hue].bg};`);
      lines.push(`    --satrain-${hue}-mark: ${p.hues[hue].mark};`);
    }
    lines.push(`    --satrain-mark-ink: ${p.markInk};`);
    return `  ${selector} {\n${lines.join("\n")}\n  }`;
  };
  return `/* GENERATED by packages/tools/src/gen-palette.ts, do not edit. Contrast-gated (docs/internals/design-system.md §3.3). */
@layer satrain.tokens {
${block(':where(.satrain-root), :where(.satrain-root[data-satrain-theme="light"])', palette.light)}
  @media screen {
${block(':where(.satrain-root[data-satrain-theme~="dark"])', palette.dark).replace(/^/gm, "  ")}
  }
  @media screen and (prefers-color-scheme: dark) {
${block(":where(.satrain-root:not([data-satrain-theme]))", palette.dark).replace(/^/gm, "  ")}
  }
}
`;
}
