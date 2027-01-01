import type { JSONObject, PresetName, SatrainEditor } from "@satrain/core";
import type { ThemeName } from "@satrain/react";
import { type MountedEditor, type MountOptions, mountEditor } from "./mount.tsx";
import {
  EMPTY,
  FORMATS,
  missingText,
  read,
  type Source,
  sourceOf,
  type ValueFormat,
} from "./value.ts";

/** Events of `<satrain-editor>`. */
export interface SatrainElementEventMap {
  /** The editor is on the page. `detail` is the editor. */
  readonly "satrain-ready": CustomEvent<SatrainEditor>;
  /** A value that was set could not be read, or an option does not exist. The document is unchanged. */
  readonly "satrain-error": CustomEvent<Error>;
  /** The document changed and the person paused. Read `value`, `json` or `editor`. */
  readonly input: Event;
  /** The focus left after a change. */
  readonly change: Event;
}

// Importing this file on a server must not fail: there the class exists and is never made.
const Base: typeof HTMLElement =
  typeof HTMLElement === "undefined"
    ? (class {} as typeof HTMLElement) // as-ok: a stand-in for a place without elements
    : HTMLElement;

const flag = (value: string): boolean => !/^(false|off|no)$/i.test(value);

/** Attribute to option. An attribute that is not there leaves the option at its default. */
// module-state-ok: immutable lookup, never mutated
const ATTRIBUTES: Readonly<Record<string, (value: string) => MountOptions>> = {
  preset: (v) => ({ preset: v as PresetName }), // as-ok: the engine refuses an unknown name with a clear error
  theme: (v) => ({ theme: v as ThemeName }), // as-ok: an unknown name follows the system
  locale: (v) => ({ locale: v }),
  placeholder: (v) => ({ placeholder: v }),
  dir: (v) => (v === "rtl" || v === "ltr" ? { dir: v } : {}),
  "aria-label": (v) => ({ ariaLabel: v }),
  toolbar: (v) => ({ toolbar: flag(v) }),
  frame: (v) => ({ frame: v === "none" ? "none" : "box" }),
  width: (v) => (v === "narrow" || v === "wide" || v === "full" ? { width: v } : {}),
  "status-bar": (v) => ({ statusBar: flag(v) }),
  shadow: (v) => ({ shadow: flag(v) }),
  styles: (v) => ({ styles: flag(v) }),
};
/** Attributes that decide the mode or belong to the form. */
// module-state-ok: immutable lookup, never mutated
const STATE: readonly string[] = ["readonly", "disabled", "required", "format", "value"];
/** Properties a framework may set before the element is defined (`format` first: the value is read with it). */
// module-state-ok: immutable lookup, never mutated
const PROPERTIES: readonly string[] = [
  "format",
  "options",
  "value",
  "json",
  "readOnly",
  "disabled",
  "required",
  "name",
];

/**
 * `<satrain-editor>`: the whole editor as an element, for any framework or none. It brings its own styles, follows the
 * `lang` around it, takes part in forms like a `<textarea>`, and starts with the HTML you put inside it.
 *
 * @example
 * ```html
 * <form method="post">
 *   <satrain-editor name="body" placeholder="Write something" required></satrain-editor>
 *   <button>Save</button>
 * </form>
 * ```
 * @since 0.1.0
 */
export class SatrainEditorElement extends Base {
  /** The browser treats it as a form control. */
  static readonly formAssociated: boolean = true;
  /** @internal */
  static get observedAttributes(): string[] {
    return [...Object.keys(ATTRIBUTES), ...STATE];
  }

  readonly #internals: ElementInternals | null;
  #options: MountOptions = {};
  #mounted: MountedEditor | null = null;
  #box: HTMLElement | null = null;
  #tree: Node | null = null;
  /** The document while the element is off the page, or not on it yet. */
  #kept: Source | null = null;
  /** What `value` was when the element left the page. */
  #left: { readonly format: ValueFormat; readonly text: string } | null = null;
  /** What a form reset goes back to. */
  #initial: Source = EMPTY;
  #form: HTMLFormElement | null = null;
  #formDisabled = false;
  #cache: { readonly version: number; readonly text: string } | null = null;
  /** Version of the document when the focus came in, to know at the end whether anything changed. */
  #committed = 0;
  #queued = false;
  /** Its options were refused: the text is kept, and another option tries again. */
  #failed = false;
  /** The options last handed on, to know which attribute was taken away since. */
  #given: MountOptions = {};
  #empty = true;
  #shown = false;

  constructor() {
    super();
    this.#internals = typeof this.attachInternals === "function" ? this.attachInternals() : null;
    // A click on its <label> arrives here as a click on the element itself.
    this.addEventListener("click", (event) => {
      if (event.target === this) this.focus();
    });
  }

  // ---- what a page reads and sets ----

  /** The editor itself: commands, selection, search, events. `null` while the element is not in a page. */
  get editor(): SatrainEditor | null {
    return this.#mounted?.editor ?? null;
  }

  /** The options of {@link mountEditor}. Setting it changes the ones you name, and they win over attributes. */
  get options(): MountOptions {
    return this.#options;
  }
  set options(next: MountOptions) {
    const { content, contentType, ...rest } = next;
    this.#options = { ...this.#options, ...rest };
    if (content !== undefined) this.#load({ content, ...(contentType ? { contentType } : {}) });
    this.#refresh();
  }

  /** The document as text in the chosen {@link format}. This is what a form sends. */
  get value(): string {
    const editor = this.editor;
    if (!editor) {
      if (this.#left?.format === this.format) return this.#left.text;
      const kept = this.#kept?.content;
      return kept === undefined ? "" : typeof kept === "string" ? kept : JSON.stringify(kept);
    }
    if (this.#cache?.version === editor.version) return this.#cache.text;
    const text = read(editor, this.format);
    this.#cache = { version: editor.version, text };
    return text;
  }
  set value(next: string | JSONObject | null | undefined) {
    // A two-way binding hands back what it was just given: that is not a new document, and the caret stays.
    if (typeof next === "string" && this.editor && next === this.value) return;
    this.#load(sourceOf(next, this.format));
  }

  /** The document as JSON (keeps everything). `null` while there is none. */
  get json(): JSONObject | null {
    if (this.editor) return this.editor.getJSON();
    const kept = this.#kept?.content;
    return kept && typeof kept === "object" && !Array.isArray(kept) ? (kept as JSONObject) : null; // as-ok: only documents are kept
  }
  set json(next: JSONObject | null) {
    this.#load(sourceOf(next, "json"));
  }

  /** What `value` holds. Default: `json`. */
  get format(): ValueFormat {
    const name = this.getAttribute("format") ?? "json";
    return FORMATS.includes(name) ? (name as ValueFormat) : "json"; // as-ok: checked on this line
  }
  set format(next: ValueFormat) {
    this.setAttribute("format", next);
  }

  /** The name a form sends the value under. */
  get name(): string {
    return this.getAttribute("name") ?? "";
  }
  set name(next: string) {
    this.setAttribute("name", next);
  }

  /** Can be read and copied, not changed. */
  get readOnly(): boolean {
    return this.hasAttribute("readonly");
  }
  set readOnly(on: boolean) {
    this.toggleAttribute("readonly", on);
  }

  /** Cannot be changed and is left out of the form. */
  get disabled(): boolean {
    return this.hasAttribute("disabled");
  }
  set disabled(on: boolean) {
    this.toggleAttribute("disabled", on);
  }

  /** A form with an empty editor is not sent. */
  get required(): boolean {
    return this.hasAttribute("required");
  }
  set required(on: boolean) {
    this.toggleAttribute("required", on);
  }

  /** The form it belongs to. */
  get form(): HTMLFormElement | null {
    return this.#internals?.form ?? null;
  }
  /** Kind of control, for code that looks at the elements of a form. */
  get type(): string {
    return "satrain-editor";
  }
  /** See `ElementInternals.validity`. */
  get validity(): ValidityState | undefined {
    return this.#internals?.validity;
  }
  /** Why the value is not accepted, in the browser's own words. */
  get validationMessage(): string {
    return this.#internals?.validationMessage ?? "";
  }
  /** Whether the form checks it. */
  get willValidate(): boolean {
    return this.#internals?.willValidate ?? false;
  }
  /** `true` when a form would accept it. */
  checkValidity(): boolean {
    return this.#internals?.checkValidity() ?? true;
  }
  /** Like {@link checkValidity}, and tells the person. */
  reportValidity(): boolean {
    return this.#internals?.reportValidity() ?? true;
  }

  /** Put the caret in the text. */
  override focus(): void {
    this.editor?.focus();
  }
  /** Take the focus out of the text. */
  override blur(): void {
    this.editor?.blur();
  }

  // ---- what the browser calls ----

  /** @internal */
  connectedCallback(): void {
    if (this.#mounted) {
      // Moved within one task: the same editor goes on, unless it is now in another tree (its styles and menus are not there).
      if (this.#tree === this.getRootNode()) return;
      this.#leave();
    }
    const doc = this.ownerDocument;
    if (doc.readyState === "loading" && !this.nextSibling && !this.#kept)
      // The parser has not reached what is inside yet.
      doc.addEventListener("DOMContentLoaded", () => this.#enter(), { once: true });
    else this.#enter();
  }

  /** @internal */
  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (!this.isConnected) this.#leave();
    });
  }

  /** @internal */
  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (before === after) return;
    if (name === "value") {
      this.#initial = sourceOf(after, this.format);
      this.value = after;
      return;
    }
    if (name === "format") this.#cache = null;
    if (name === "required") this.#check(true);
    this.#refresh();
  }

  /** @internal */
  formAssociatedCallback(form: HTMLFormElement | null): void {
    this.#form?.removeEventListener("formdata", this.#send);
    this.#form = form;
    form?.addEventListener("formdata", this.#send);
  }
  /** @internal */
  formDisabledCallback(disabled: boolean): void {
    this.#formDisabled = disabled;
    this.#refresh();
  }
  /** @internal */
  formResetCallback(): void {
    this.#load(this.#initial);
  }

  // ---- inside ----

  /** Exact at the moment the form asks, and nothing is computed while the person types. */
  readonly #send = (event: FormDataEvent): void => {
    if (this.name && !this.disabled && !this.#formDisabled)
      event.formData.append(this.name, this.value);
  };

  #enter(): void {
    if (this.#mounted || !this.isConnected) return;
    for (const name of PROPERTIES) this.#adopt(name);
    if (!this.#kept) {
      const inside = this.innerHTML.trim();
      if (inside) this.#initial = { content: inside, contentType: "html" };
      this.#kept = this.#initial;
    }
    const box = this.ownerDocument.createElement("div");
    // The text's own events stay inside: `input` on the element means that the document changed.
    for (const type of ["input", "beforeinput", "change"])
      box.addEventListener(type, (e) => e.stopPropagation());
    const before = [...this.childNodes];
    this.replaceChildren(box);
    this.#given = this.#resolved();
    try {
      this.#mounted = mountEditor(box, { ...this.#given, ...this.#kept });
    } catch (error) {
      // An option that does not exist must not cost the text: it stays in the page and in `value`, so a form still sends
      // it, and the next change of an attribute or option tries again.
      this.replaceChildren(...before);
      this.#failed = true;
      this.#complain(error, "could not start with these options. Its text is kept.");
      return;
    }
    this.#box = box;
    this.#tree = this.getRootNode();
    this.#kept = null;
    this.#left = null;
    this.#failed = false;
    this.#wire(this.#mounted.editor);
  }

  #leave(): void {
    const mounted = this.#mounted;
    if (!mounted) return;
    mounted.editor.flush();
    this.#left = { format: this.format, text: this.value };
    this.#kept = { content: mounted.editor.getJSON() };
    this.#mounted = null;
    this.#cache = null;
    mounted.destroy();
    this.#box?.remove();
    this.#box = null;
  }

  /** A property set on the plain element, before this class was attached to it. */
  #adopt(name: string): void {
    if (!Object.hasOwn(this, name)) return;
    const value: unknown = Reflect.get(this, name);
    Reflect.deleteProperty(this, name);
    Reflect.set(this, name, value);
  }

  #wire(editor: SatrainEditor): void {
    this.#cache = null;
    this.#check(true);
    editor.subscribe(() => this.#check(false));
    editor.on("focus", () => {
      this.#committed = editor.version;
    });
    editor.on("blur", () => {
      if (editor.version === this.#committed) return;
      this.#committed = editor.version;
      editor.flush(); // `input` comes before `change`
      this.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  /** `required`: looked at after every edit, told to the browser only when the answer changes. */
  #check(force: boolean): void {
    const editor = this.editor;
    if (!editor || !this.#internals) return;
    const empty = editor.isEmpty();
    if (!force && empty === this.#empty) return;
    this.#empty = empty;
    const surface = this.#box?.querySelector<HTMLElement>("[contenteditable]");
    if (this.required && empty)
      this.#internals.setValidity(
        { valueMissing: true },
        missingText(this.ownerDocument),
        surface ?? undefined,
      );
    else this.#internals.setValidity({});
  }

  #load(source: Source): void {
    const editor = this.editor;
    if (!editor) {
      this.#kept = source;
      this.#left = null;
      return;
    }
    this.#cache = null;
    const result = editor.setContent(
      source.content ?? "",
      source.contentType ? { contentType: source.contentType } : {},
    );
    if (!result.ok)
      this.#complain(
        result.error,
        `could not read this value as ${this.format}. For HTML or Markdown, set format="html" or format="markdown" on the element.`,
      );
    this.#check(true);
  }

  #complain(cause: unknown, what: string): void {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    this.dispatchEvent(new CustomEvent("satrain-error", { detail: error }));
    // biome-ignore lint/suspicious/noConsole: a value that cannot be read would otherwise look like an empty editor
    console.error(`[satrain] <satrain-editor> ${what}`, error);
  }

  /** Attributes and options as {@link mountEditor} takes them. */
  #resolved(): MountOptions {
    const own = this.#options;
    const fromAttributes: MountOptions = Object.assign(
      {},
      ...Object.entries(ATTRIBUTES).map(([name, option]) => {
        const value = this.getAttribute(name);
        return value === null ? {} : option(value);
      }),
    );
    const locked = this.disabled || this.#formDisabled || this.readOnly;
    return {
      ...fromAttributes,
      ...own,
      mode: locked ? "readOnly" : (own.mode ?? "edit"),
      onChange: this.#changed,
      onMount: this.#arrived,
    };
  }

  // One function each, for as long as the element lives: a new one on every update would count as a change.
  readonly #changed: NonNullable<MountOptions["onChange"]> = (event) => {
    this.#options.onChange?.(event);
    this.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  };
  readonly #arrived = (editor: SatrainEditor): void => {
    this.#options.onMount?.(editor);
    this.#check(true);
    if (!this.#shown && this.hasAttribute("autofocus")) editor.focus("end");
    this.#shown = true;
    this.dispatchEvent(new CustomEvent("satrain-ready", { detail: editor }));
  };

  /** Several attributes set in a row are one update. */
  #refresh(): void {
    if (this.#queued || (!this.#mounted && !this.#failed)) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      const mounted = this.#mounted;
      if (!mounted) return this.#enter(); // it could not start: perhaps it can now
      const before = mounted.editor;
      const next = this.#resolved();
      const gone = Object.keys(this.#given).filter((key) => !(key in next));
      try {
        mounted.update({ ...Object.fromEntries(gone.map((key) => [key, undefined])), ...next });
      } catch (error) {
        this.#complain(error, "could not take this option. The editor goes on as it was.");
        return;
      }
      this.#given = next;
      if (mounted.editor !== before) this.#wire(mounted.editor);
    });
  }
}

/**
 * Register the element. Importing the package does it for you under `satrain-editor`; call this for another name.
 *
 * @example
 * ```ts
 * import { defineSatrainElement } from "@satrain/element";
 *
 * defineSatrainElement("note-editor");
 * ```
 * @since 0.1.0
 */
export function defineSatrainElement(name: `${string}-${string}` = "satrain-editor"): void {
  if (typeof customElements === "undefined" || customElements.get(name)) return;
  // A class can be registered once: every name gets its own.
  customElements.define(name, class extends SatrainEditorElement {});
}
