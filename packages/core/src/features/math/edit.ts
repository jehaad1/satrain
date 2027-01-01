import type { Translator } from "../../i18n/translator.ts";

/** The panel's words, in its own chunk (hosts add a locale with `editor.t.extend`). */
// module-state-ok: immutable catalogue
const MESSAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: { "math.placeholder": "TeX, like x^2 + 1", "math.done": "Done" },
  ar: { "math.placeholder": "TeX مثل x^2 + 1", "math.done": "تم" },
};

/** What {@link editTex} needs to know of the equation it edits. */
export interface TexField {
  /** The equation's element: the panel is put in it. */
  readonly dom: HTMLElement;
  readonly display: boolean;
  readonly latex: string;
  readonly words: Translator;
  readonly onInput: () => void;
  /** Editing is over: the new source, or `null` to keep the old one; `focus`: the text wants the focus back. */
  readonly onDone: (latex: string | null, focus: boolean) => void;
}

/**
 * A TeX field on a small panel under the formula. Nothing on the page moves for it. Enter finishes (Shift+Enter is a
 * new line in a block equation), Escape keeps the old formula, leaving the field keeps what was typed.
 */
export function editTex(at: TexField): { readonly value: () => string; close(): void } {
  const { dom, display, words } = at;
  const doc = dom.ownerDocument;
  words.extend(MESSAGES);
  const panel = doc.createElement(display ? "div" : "span");
  panel.className = "satrain-math__edit";
  const field = doc.createElement("textarea");
  field.className = "satrain-math__field";
  field.dir = "ltr";
  field.spellcheck = false;
  field.autocapitalize = "off";
  field.enterKeyHint = "done";
  field.value = at.latex;
  field.placeholder = words.tx("math.placeholder");
  field.setAttribute("aria-label", words.tx("math.placeholder"));
  const done = doc.createElement("button");
  done.type = "button";
  done.className = "satrain-btn";
  done.dataset["variant"] = "primary";
  done.textContent = words.tx("math.done");
  panel.append(field, done);

  let open = true;
  const finish = (keep: boolean): void => {
    if (!open) return;
    open = false;
    const { activeElement } = doc;
    // A press elsewhere already says where the focus goes; it comes back only from here, or from nowhere.
    const back = !activeElement || activeElement === doc.body || panel.contains(activeElement);
    const picture = panel.cloneNode(true) as HTMLElement; // as-ok: a clone has the type of its source
    panel.remove();
    dom.classList.remove("is-editing");
    at.onDone(keep ? field.value : null, back);
    leave(picture, field.value, dom);
  };
  // Grows with its lines (counted, never measured), so a long formula stays in view.
  const grow = (): void => {
    field.rows = Math.min(12, field.value.split("\n").length);
  };
  field.addEventListener("input", () => {
    grow();
    at.onInput();
  });
  field.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") finish(false);
    else if (e.key === "Enter" && !(display && e.shiftKey)) finish(true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  field.addEventListener("blur", () => finish(true));
  done.addEventListener("mousedown", (e) => e.preventDefault()); // the field keeps the focus until it is done
  done.addEventListener("click", () => finish(true));

  grow();
  dom.classList.add("is-editing");
  dom.append(panel);
  place(panel, dom);
  field.focus({ preventScroll: true });
  field.setSelectionRange(field.value.length, field.value.length);
  return { value: () => field.value, close: () => finish(false) };
}

/** The panel is gone at once for everything but the eye: a picture of it fades in its place (`math.css`). */
function leave(picture: HTMLElement, value: string, dom: HTMLElement): void {
  if (!dom.isConnected) return;
  const field = picture.querySelector("textarea");
  if (field) field.value = value;
  picture.inert = true;
  picture.setAttribute("aria-hidden", "true");
  picture.setAttribute("data-leaving", "");
  const gone = (): void => picture.remove();
  picture.addEventListener("animationend", gone);
  setTimeout(gone, 300); // no animation runs in a hidden page
  dom.append(picture);
}

/** Under the formula, centered on it, and never past the edges of the page. */
function place(panel: HTMLElement, dom: HTMLElement): void {
  const page = panel.offsetParent?.getBoundingClientRect(); // geometry-ok: once, when it opens
  if (!page) return;
  const own = dom.getBoundingClientRect(); // geometry-ok: once, when it opens
  const width = panel.offsetWidth; // geometry-ok: once, when it opens
  const wanted = own.left + own.width / 2 - width / 2 - page.left;
  panel.style.left = `${Math.max(0, Math.min(wanted, page.width - width))}px`;
}
