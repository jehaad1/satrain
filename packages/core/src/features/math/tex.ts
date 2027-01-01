import { closeRoots } from "./roots.ts";

/**
 * TeX as people write it in notes, to MathML, which every current browser draws by itself: no library, no fonts to
 * fetch. What it does not know it refuses (`null`), so a formula is shown as its source and never wrong.
 */

const NS = "http://www.w3.org/1998/Math/MathML";

const table = (list: string): ReadonlyMap<string, string> =>
  new Map(
    list
      .trim()
      .split(/\s+/)
      .map((pair) => {
        const cut = pair.indexOf(":");
        return [pair.slice(0, cut), pair.slice(cut + 1)];
      }),
  );

const LETTERS = table(`
alpha:α beta:β gamma:γ delta:δ epsilon:ϵ varepsilon:ε zeta:ζ eta:η theta:θ vartheta:ϑ iota:ι kappa:κ lambda:λ mu:μ nu:ν
xi:ξ omicron:ο pi:π varpi:ϖ rho:ρ varrho:ϱ sigma:σ varsigma:ς tau:τ upsilon:υ phi:ϕ varphi:φ chi:χ psi:ψ omega:ω
Gamma:Γ Delta:Δ Theta:Θ Lambda:Λ Xi:Ξ Pi:Π Sigma:Σ Upsilon:Υ Phi:Φ Psi:Ψ Omega:Ω
infty:∞ partial:∂ nabla:∇ hbar:ℏ ell:ℓ Re:ℜ Im:ℑ aleph:ℵ emptyset:∅ varnothing:∅ imath:ı jmath:ȷ wp:℘ angle:∠ degree:°
top:⊤ bot:⊥ triangle:△ square:□ checkmark:✓`);

const SIGNS = table(`
times:× cdot:⋅ div:÷ pm:± mp:∓ ast:∗ star:⋆ circ:∘ bullet:∙ oplus:⊕ ominus:⊖ otimes:⊗ oslash:⊘ odot:⊙ wedge:∧ land:∧
vee:∨ lor:∨ cap:∩ cup:∪ setminus:∖ sqcap:⊓ sqcup:⊔ uplus:⊎ amalg:⨿ dagger:†
le:≤ leq:≤ leqslant:⩽ ge:≥ geq:≥ geqslant:⩾ ne:≠ neq:≠ lt:< gt:> ll:≪ gg:≫ approx:≈ equiv:≡ sim:∼ simeq:≃ cong:≅ propto:∝
asymp:≍ doteq:≐ prec:≺ succ:≻ preceq:⪯ succeq:⪰ subset:⊂ supset:⊃ subseteq:⊆ supseteq:⊇ subsetneq:⊊ in:∈ notin:∉ ni:∋
mid:∣ nmid:∤ parallel:∥ perp:⊥ vdash:⊢ dashv:⊣ models:⊨ triangleq:≜ coloneqq:≔ lesssim:≲ gtrsim:≳
to:→ rightarrow:→ leftarrow:← gets:← leftrightarrow:↔ Rightarrow:⇒ Leftarrow:⇐ Leftrightarrow:⇔ implies:⟹ impliedby:⟸ iff:⟺
mapsto:↦ longrightarrow:⟶ longleftarrow:⟵ longmapsto:⟼ hookrightarrow:↪ uparrow:↑ downarrow:↓ updownarrow:↕ Uparrow:⇑
Downarrow:⇓ nearrow:↗ searrow:↘ rightharpoonup:⇀ rightleftharpoons:⇌
forall:∀ exists:∃ nexists:∄ neg:¬ lnot:¬ therefore:∴ because:∵ ldots:… dots:… cdots:⋯ vdots:⋮ ddots:⋱ prime:′ colon::
lbrace:{ rbrace:} {:{ }:} %:% $:$ &:& #:# _:_ |:‖ Vert:‖ lVert:‖ rVert:‖ vert:| lvert:| rvert:| langle:⟨ rangle:⟩ lceil:⌈ rceil:⌉
lfloor:⌊ rfloor:⌋ backslash:\\ lbrack:[ rbrack:]`);

/** Operators that take what is under and over them, large in a formula of its own. */
const LARGE = table(`
sum:∑ prod:∏ coprod:∐ bigcup:⋃ bigcap:⋂ bigvee:⋁ bigwedge:⋀ bigoplus:⨁ bigotimes:⨂ int:∫ iint:∬ iiint:∭ oint:∮`);

// module-state-ok: immutable
const NAMED = new Set(
  "sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan log ln lg exp det dim ker deg gcd hom arg lim limsup liminf max min sup inf Pr".split(
    " ",
  ),
);
// module-state-ok: immutable
const UNDER = new Set("lim limsup liminf max min sup inf det gcd Pr".split(" "));
const ACCENTS = table(`
hat:^ widehat:^ bar:‾ overline:‾ vec:→ overrightarrow:→ dot:˙ ddot:¨ tilde:~ widetilde:~ check:ˇ breve:˘ acute:´ grave:\``);
const SPACES = table(`
,:0.167em ;:0.278em !:-0.167em quad:1em qquad:2em thinspace:0.167em enspace:0.5em`);
/** Alphabets: where their capitals, small letters and digits start in Unicode, and the letters that live elsewhere. */
const ALPHABETS: Readonly<Record<string, readonly [number, number, number, string]>> = {
  mathbf: [0x1d400, 0x1d41a, 0x1d7ce, ""],
  boldsymbol: [0x1d468, 0x1d482, 0x1d7ce, ""],
  mathbb: [0x1d538, 0x1d552, 0x1d7d8, "CℂHℍNℕPℙQℚRℝZℤ"],
  mathcal: [0x1d49c, 0x1d4b6, 0, "BℬEℰFℱHℋIℐLℒMℳRℛeℯgℊoℴ"],
  mathscr: [0x1d49c, 0x1d4b6, 0, "BℬEℰFℱHℋIℐLℒMℳRℛeℯgℊoℴ"],
  mathfrak: [0x1d504, 0x1d51e, 0, "CℭHℌIℑRℜZℨ"],
  mathsf: [0x1d5a0, 0x1d5ba, 0x1d7e2, ""],
  mathtt: [0x1d670, 0x1d68a, 0x1d7f6, ""],
};
const FENCES: Readonly<Record<string, readonly [string, string]>> = {
  matrix: ["", ""],
  pmatrix: ["(", ")"],
  bmatrix: ["[", "]"],
  Bmatrix: ["{", "}"],
  vmatrix: ["|", "|"],
  Vmatrix: ["‖", "‖"],
  cases: ["{", ""],
  aligned: ["", ""],
  align: ["", ""],
  "align*": ["", ""],
  gathered: ["", ""],
  array: ["", ""],
};

const TOKEN = /\\(?:[A-Za-z]+\*?|[\s\S])|[\s\S]/gu;
/** Groups and arguments inside of each other. */
const DEPTH = 120;

class Unknown extends Error {}

class Reader {
  private readonly tokens: readonly string[];
  private at = 0;
  private depth = 0;

  private readonly doc: Document;
  private readonly display: boolean;

  constructor(tex: string, doc: Document, display: boolean) {
    this.doc = doc;
    this.display = display;
    this.tokens = tex.match(TOKEN) ?? [];
  }

  all(): Element[] {
    const out = this.row(() => false);
    if (this.at < this.tokens.length) throw new Unknown(); // a closing brace nobody opened
    return out;
  }

  private el(
    name: string,
    content: string | readonly Element[],
    attrs: Record<string, string> = {},
  ): Element {
    const el = this.doc.createElementNS(NS, name);
    // A strict policy refuses a `style` attribute, not a style that is set (EC-SEC-07).
    for (const [k, v] of Object.entries(attrs))
      if (k === "style" && "style" in el)
        (el as MathMLElement).style.cssText = v; // as-ok: checked
      else el.setAttribute(k, v);
    if (typeof content === "string") el.textContent = content;
    else el.append(...content);
    return el;
  }
  private group(parts: readonly Element[]): Element {
    const [only] = parts;
    return parts.length === 1 && only ? only : this.el("mrow", parts);
  }
  private op(text: string, attrs: Record<string, string> = {}): Element {
    return this.el("mo", text, attrs);
  }

  private peek(): string | undefined {
    while (/^\s$/.test(this.tokens[this.at] ?? "")) this.at++;
    return this.tokens[this.at];
  }
  private take(): string {
    const t = this.peek();
    if (t === undefined) throw new Unknown();
    this.at++;
    return t;
  }
  private expect(token: string): void {
    if (this.take() !== token) throw new Unknown();
  }

  /** Everything up to a token that ends it (which stays), with what is set below and above each piece. */
  private row(ends: (token: string) => boolean): Element[] {
    if (++this.depth > DEPTH) throw new Unknown();
    const out: Element[] = [];
    for (let t = this.peek(); t !== undefined && t !== "}" && !ends(t); t = this.peek()) {
      if (t === "^" || t === "_") out.push(this.scripts(this.el("mrow", [])));
      else {
        const piece = this.piece();
        if (piece) out.push(this.scripts(piece));
        // A function stands off from what it is said of: sin x, lim 1/x; never from its own bracket.
        if (
          NAMED.has(t.slice(1)) &&
          !/^(?:[()[\]{},}=+-]|\\(?:left|right|end|\\))?$/.test(this.peek() ?? "")
        )
          out.push(this.el("mspace", "", { width: "0.167em" }));
      }
    }
    this.depth--;
    return out;
  }

  /** A `{group}` or the one thing that comes next. */
  private arg(): Element {
    if (++this.depth > DEPTH) throw new Unknown();
    const arg = this.next();
    this.depth--;
    return arg;
  }
  private next(): Element {
    if (this.peek() === "{") {
      this.at++;
      const inner = this.row(() => false);
      this.expect("}");
      return this.group(inner);
    }
    if (/^\d$/.test(this.peek() ?? "")) return this.el("mn", this.take()); // one digit, as TeX reads x^23
    return this.piece() ?? this.arg();
  }
  /** The plain text of a `{group}`, spaces kept. */
  private words(): string {
    this.expect("{");
    let text = "";
    let open = 0;
    for (;;) {
      const t = this.tokens[this.at++];
      if (t === undefined) throw new Unknown();
      if (t === "}" && open-- === 0) return text;
      if (t === "{") open++;
      text += t.length > 1 && t[0] === "\\" ? t.slice(1) : t;
    }
  }

  private scripts(base: Element): Element {
    let below: Element | null = null;
    let above: Element | null = null;
    let primes = "";
    for (let t = this.peek(); t === "^" || t === "_" || t === "'"; t = this.peek()) {
      this.at++;
      if (t === "'") primes += "′";
      else if (t === "_") {
        if (below) throw new Unknown();
        below = this.arg();
      } else {
        if (above) throw new Unknown();
        above = this.arg();
      }
    }
    if (primes) above = above ? this.el("mrow", [this.op(primes), above]) : this.op(primes);
    if (!below && !above) return base;
    const stacked = base.getAttribute("data-stack") !== null && this.display;
    const names = stacked ? ["munder", "mover", "munderover"] : ["msub", "msup", "msubsup"];
    const [under, over, both] = names;
    const name = below && above ? both : below ? under : over;
    return this.el(name ?? "mrow", [base, ...(below ? [below] : []), ...(above ? [above] : [])]);
  }

  private delimiter(): string {
    const t = this.take();
    if (t === ".") return "";
    if (t === "<") return "⟨";
    if (t === ">") return "⟩";
    const name = t.length > 1 ? SIGNS.get(t.slice(1)) : t;
    if (!name) throw new Unknown();
    return name;
  }
  private fenced(open: string, inner: readonly Element[], close: string): Element {
    return this.el("mrow", [
      ...(open ? [this.op(open, { fence: "true", form: "prefix", stretchy: "true" })] : []),
      ...inner,
      ...(close ? [this.op(close, { fence: "true", form: "postfix", stretchy: "true" })] : []),
    ]);
  }

  private piece(): Element | null {
    const t = this.take();
    if (t === "{") {
      this.at--;
      return this.arg();
    }
    if (t === "&" || t === "\\") throw new Unknown();
    if (/\d/.test(t) || (t === "." && /\d/.test(this.tokens[this.at] ?? ""))) {
      let n = t;
      while (/^[\d.]$/.test(this.tokens[this.at] ?? "") || this.thousands())
        n += this.tokens[this.at++];
      return this.el("mn", n);
    }
    if (t[0] !== "\\" || t.length === 1) {
      if (/[\p{L}]/u.test(t)) return this.letters(t);
      if (t === "~") return this.el("mspace", "", { width: "0.333em" });
      return this.op(
        t === "-" ? "−" : t === "*" ? "∗" : t,
        /[()[\]|]/.test(t) ? { stretchy: "false" } : {},
      );
    }
    return this.command(t.slice(1));
  }
  private thousands(): boolean {
    return (
      this.tokens[this.at] === "," &&
      /^\d{3}(?!\d)/.test(this.tokens.slice(this.at + 1, this.at + 5).join(""))
    );
  }
  /** Latin letters are each a variable; a word in another script (Arabic) stays one word. */
  private letters(first: string): Element {
    let word = first;
    if (/[^\p{Script=Latin}\p{Script=Greek}]/u.test(first))
      while (/^[\p{L}\p{M}]$/u.test(this.tokens[this.at] ?? "")) word += this.tokens[this.at++];
    return this.el("mi", word, word.length > first.length ? { mathvariant: "normal" } : {});
  }

  private command(name: string): Element | null {
    const letter = LETTERS.get(name);
    if (letter) return this.el("mi", letter, /^[A-Z]/.test(name) ? { mathvariant: "normal" } : {});
    const sign = SIGNS.get(name);
    if (sign) return this.op(sign, /^[()[\]|‖{}⟨⟩⌈⌉⌊⌋]$/u.test(sign) ? { stretchy: "false" } : {});
    const large = LARGE.get(name);
    if (large) {
      const stack = name.includes("int") ? {} : { "data-stack": "" };
      return this.op(large, { largeop: String(this.display), ...stack });
    }
    if (NAMED.has(name))
      return this.el("mi", name.replace(/^lim(?=.)/, "lim "), {
        mathvariant: "normal",
        ...(UNDER.has(name) ? { "data-stack": "" } : {}),
      });
    const space = name === " " ? "0.25em" : name === ":" ? "0.222em" : SPACES.get(name);
    if (space) return this.el("mspace", "", { width: space });
    const accent = ACCENTS.get(name);
    if (accent)
      return this.el(
        "mover",
        [this.arg(), this.op(accent, { stretchy: String(/^(?:wide|over)/.test(name)) })],
        {
          accent: "true",
        },
      );
    if (Object.hasOwn(ALPHABETS, name)) return this.alphabet(name);
    return this.structure(name);
  }

  private alphabet(name: string): Element {
    const [upper = 0, lower = 0, digit = 0, others = ""] = ALPHABETS[name] ?? [];
    const own = [...others];
    const text = [...(this.peek() === "{" ? this.words() : this.take())]
      .map((ch) => {
        const special = own.indexOf(ch);
        if (special >= 0 && special % 2 === 0) return own[special + 1];
        const code = ch.charCodeAt(0);
        if (/[A-Z]/.test(ch)) return String.fromCodePoint(upper + code - 65);
        if (/[a-z]/.test(ch)) return String.fromCodePoint(lower + code - 97);
        return /\d/.test(ch) && digit ? String.fromCodePoint(digit + code - 48) : ch;
      })
      .join("");
    return this.el("mi", text, { mathvariant: "normal" });
  }

  private structure(name: string): Element | null {
    switch (name) {
      case "frac":
      case "dfrac":
      case "tfrac":
      case "cfrac": {
        const attrs = name === "dfrac" ? { displaystyle: "true" } : {};
        return this.el("mfrac", [this.arg(), this.arg()], attrs);
      }
      case "binom":
        return this.fenced(
          "(",
          [this.el("mfrac", [this.arg(), this.arg()], { linethickness: "0" })],
          ")",
        );
      case "sqrt": {
        if (this.peek() !== "[") return this.el("msqrt", [this.arg()]);
        this.at++;
        const index = this.group(this.row((t) => t === "]"));
        this.expect("]");
        return this.el("mroot", [this.arg(), index]);
      }
      case "text":
      case "textrm":
      case "mbox":
        return this.el("mtext", this.words().replace(/^ | $/g, "\u00a0"));
      case "textbf":
        return this.el("mtext", this.words(), { style: "font-weight:bold" });
      case "textit":
        return this.el("mtext", this.words(), { style: "font-style:italic" });
      case "mathrm":
      case "operatorname":
      case "operatorname*":
        return this.el("mi", this.words(), {
          mathvariant: "normal",
          ...(name.endsWith("*") ? { "data-stack": "" } : {}),
        });
      case "mathit":
        return this.el("mi", this.words());
      case "underline":
        return this.el("munder", [this.arg(), this.op("_", { stretchy: "true" })]);
      case "overbrace":
      case "underbrace": {
        const over = name === "overbrace";
        return this.el(
          over ? "mover" : "munder",
          [this.arg(), this.op(over ? "⏞" : "⏟", { stretchy: "true" })],
          {
            "data-stack": "",
          },
        );
      }
      case "overset":
      case "stackrel": {
        const above = this.arg();
        return this.el("mover", [this.arg(), above]);
      }
      case "underset": {
        const below = this.arg();
        return this.el("munder", [this.arg(), below]);
      }
      case "boxed":
        return this.el("mrow", [this.arg()], { style: "border:1px solid;padding:.3em" });
      case "not": {
        const next = this.arg();
        next.textContent = `${next.textContent}\u0338`;
        return next;
      }
      case "bmod":
        return this.op("mod", { lspace: "0.222em", rspace: "0.222em" });
      case "pmod":
        return this.fenced(
          "(",
          [
            this.el("mi", "mod", { mathvariant: "normal" }),
            this.el("mspace", "", { width: "0.333em" }),
            this.arg(),
          ],
          ")",
        );
      case "left": {
        const open = this.delimiter();
        const parts: Element[] = [];
        for (;;) {
          parts.push(...this.row((t) => t === "\\right" || t === "\\middle"));
          if (this.take() === "\\right") break;
          parts.push(this.op(this.delimiter(), { stretchy: "true" }));
        }
        return this.fenced(open, parts, this.delimiter());
      }
      case "begin":
        return this.environment(this.words());
      default:
        if (/^[bB]ig{1,2}[lrm]?$/.test(name)) {
          const size = `${{ big: 1.2, Big: 1.8, bigg: 2.4, Bigg: 3 }[name.replace(/[lrm]$/, "")] ?? 1.2}em`;
          return this.op(this.delimiter(), { stretchy: "true", minsize: size, maxsize: size });
        }
        // Said about the size or the place of things, which the browser sees to.
        if (/^(?:displaystyle|textstyle|limits|nolimits|nonumber|notag)$/.test(name)) return null;
        throw new Unknown();
    }
  }

  private environment(name: string): Element {
    const fence = Object.hasOwn(FENCES, name) ? FENCES[name] : undefined;
    if (!fence) throw new Unknown();
    if (name === "array") this.words(); // the columns' letters
    const rows: Element[] = [];
    let cells: Element[] = [];
    const align = /^(?:align|aligned)/.test(name);
    const side = (): Record<string, string> =>
      align
        ? { style: `text-align:${cells.length % 2 ? "left" : "right"};padding-inline:0` }
        : name === "cases"
          ? { style: "text-align:left" }
          : {};
    for (;;) {
      const cell = this.row((t) => t === "&" || t === "\\\\" || t === "\\end" || t === "\\hline");
      const end = this.take();
      if (end === "\\hline") continue;
      if (end !== "\\end" || cell.length > 0 || cells.length > 0)
        cells.push(this.el("mtd", cell, side()));
      if (end === "&") continue;
      if (cells.length > 0) rows.push(this.el("mtr", cells));
      cells = [];
      if (end === "\\end") break;
    }
    if (this.words() !== name) throw new Unknown();
    const grid = this.el("mtable", rows, align ? { displaystyle: "true" } : {});
    return this.fenced(fence[0], [grid], fence[1]);
  }
}

/**
 * Draw TeX into `target` as MathML; `false`, and nothing drawn, for TeX it does not know.
 *
 * @example
 * renderTex("\\frac{a}{b}", true, element); // true
 */
export function renderTex(tex: string, display: boolean, target: HTMLElement): boolean {
  const doc = target.ownerDocument;
  try {
    const root = doc.createElementNS(NS, "math");
    if (display) root.setAttribute("display", "block");
    // Said once for screen readers and for a copy into another editor.
    const semantics = doc.createElementNS(NS, "semantics");
    const row = doc.createElementNS(NS, "mrow");
    row.append(...new Reader(tex, doc, display).all());
    const source = doc.createElementNS(NS, "annotation");
    source.setAttribute("encoding", "application/x-tex");
    source.textContent = tex;
    semantics.append(row, source);
    root.append(semantics);
    target.replaceChildren(root);
    closeRoots(root);
    return true;
  } catch (error) {
    if (error instanceof Unknown) return false;
    throw error;
  }
}
