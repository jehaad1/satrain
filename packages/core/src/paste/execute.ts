import { limitRoom, truncateFragment } from "../editor/limit-room.ts";
import { type GuardState, SOURCE_META } from "../editor/mode-guard.ts";
import { addBlocks, insertBlocks } from "../features/behaviors/insert-blocks.ts";
import type { Translator } from "../i18n/translator.ts";
import type { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { countGraphemes } from "../io/stats.ts";
import {
  closeHistory,
  Fragment,
  type Kernel,
  Slice,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { askForEmbeds } from "../policy/embeds.ts";
import type { PolicyGuard } from "../policy/policy.ts";
import type { Env } from "../registry/types.ts";
import { type Built, buildSlice } from "./build-slice.ts";
import { sliceText } from "./copy.ts";
import { cellPaste } from "./load-cells.ts";
import { placeSlice } from "./place.ts";
import { planPaste } from "./plan.ts";
import {
  fromPasteSlice,
  parseSatrainClipboard,
  sanitizeSlice,
  sliceFromJSON,
  toPasteSlice,
} from "./slice-ops.ts";
import { describeTarget } from "./target.ts";
import {
  type ClipboardPayload,
  PASTE_DEFAULTS,
  type PasteHookContext,
  type PasteOptions,
  type PastePlan,
  type PasteSettings,
  type PasteTarget,
} from "./types.ts";

/** Typed result of a paste, for events and tests. */
export interface PasteOutcome {
  readonly handled: boolean;
  /** What took the paste; `"deferred"` when it waits for the paste pipeline's chunk and lands when that arrives. */
  readonly handledBy: string;
  readonly notes: readonly string[];
  /** Only with `"deferred"`: the result, once the paste has landed. It never rejects. */
  readonly done?: Promise<PasteOutcome>;
}

/** Everything the executor needs from the editor (kept narrow so it is testable on its own). */
export interface PasteDeps {
  readonly kernel: () => Kernel | null;
  readonly env: Env;
  readonly editorId: string;
  readonly guard: GuardState;
  readonly policy: PolicyGuard;
  readonly settings: PasteSettings;
  readonly features: ReadonlySet<string>;
  readonly t: Translator;
  /** Parse Markdown into document JSON (the content engine). */
  readonly markdownToDoc: (markdown: string) => JSONObject;
  /** Normalize pasted block JSON (sanitizers, structure repair, limits). */
  readonly normalizeBlocks: (
    content: readonly Record<string, unknown>[],
  ) => readonly Record<string, unknown>[];
  readonly notice: (code: string, message: string, level?: "info" | "warning") => void;
  readonly onError: (error: SatrainError | Error) => void;
  /** Copy dropped image URLs into storage (`rehostImages`); installed by the editor when it has an uploader. */
  /** The drop was on the upper half of a block: what stands beside it goes in front of it (EC-DND-07). */
  readonly inFront?: () => boolean;
  readonly rehost?: (urls: readonly string[], fallback: (urls: readonly string[]) => void) => void;
}

/** Resolved options (settings over defaults). Lines of plain text pasted into a list are items, as from a page. */
export function optionsOf(settings: PasteSettings, target: PasteTarget): PasteOptions {
  const { hooks: _hooks, emptySelectionCopy: _copy, ...rest } = settings;
  return { ...PASTE_DEFAULTS, ...(target.inItem && { lineBreaks: "paragraph" }), ...rest };
}

/** Run a host hook, isolating failures (EC-PST-20): a throwing hook never breaks the default pipeline. */
function guarded<T>(deps: PasteDeps, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (error) {
    deps.onError(error instanceof Error ? error : new Error(String(error)));
    return fallback;
  }
}

const handled = (handledBy: string, notes: readonly string[] = []): PasteOutcome => ({
  handled: true,
  handledBy,
  notes,
});

const NOTICE_FOR: Readonly<
  Record<
    string,
    "paste.truncated" | "paste.flattened" | "paste.neutralised" | "paste.imagesDropped"
  >
> = {
  truncated: "paste.truncated",
  "depth-flattened": "paste.flattened",
  neutralised: "paste.neutralised",
  "images-dropped": "paste.imagesDropped",
}; // module-state-ok: immutable lookup table

/** The room the character limit leaves for `text` in place of the selection (`Infinity` when it fits for certain). */
const roomFor = (deps: PasteDeps, state: Kernel["state"], text: string): number => {
  const all = state.doc.textContent;
  // A string never has more letters than units: far below the limit nothing has to be counted.
  if (all.length + text.length <= deps.guard.maxCharacters) return Number.POSITIVE_INFINITY;
  const { from, to } = state.selection;
  return limitRoom(deps.guard, all, state.doc.textBetween(from, to));
};

/** Cut a pasted slice to the character limit (EC-LIM-01); the host is told once, never silently. */
function fitSlice(deps: PasteDeps, state: Kernel["state"], slice: Slice): Slice {
  const text = slice.content.textBetween(0, slice.content.size);
  const room = roomFor(deps, state, text);
  if (room === Number.POSITIVE_INFINITY || countGraphemes(text) <= room) return slice;
  deps.notice("limit.pasteTruncated", deps.t.t("paste.truncated"), "warning");
  return new Slice(truncateFragment(slice.content, room), slice.openStart, slice.openEnd);
}

function fitText(deps: PasteDeps, state: Kernel["state"], text: string): string {
  const room = roomFor(deps, state, text);
  if (room === Number.POSITIVE_INFINITY || countGraphemes(text) <= room) return text;
  deps.notice("limit.pasteTruncated", deps.t.t("paste.truncated"), "warning");
  const frag = truncateFragment(Fragment.from(state.schema.text(text)), room);
  return frag.textBetween(0, frag.size);
}

function apply(deps: PasteDeps, kernel: Kernel, built: Built, origin: "paste" | "drop"): boolean {
  const { state } = kernel;
  let tr: Transaction = state.tr;
  if (built.kind === "slice") {
    const slice =
      deps.settings.hooks?.transformPastedSlice === undefined
        ? built.slice
        : (applySliceHook(deps, state.schema, built.slice, origin) ?? built.slice);
    const fits = fitSlice(deps, state, slice);
    const cells = cellPaste.peek()?.pasteCells(state, fits);
    if (cells) tr = cells;
    else if (fits.size > 0 || !built.things?.length) placeSlice(tr, fits);
    if (built.things?.length) addBlocks(tr, built.things, { dropped: origin === "drop" });
  } else if (built.kind === "text") {
    tr = tr.insertText(fitText(deps, state, built.text));
  } else if (built.kind === "link") {
    const link = state.schema.marks["link"];
    if (!link) return false;
    tr = tr.addMark(state.selection.from, state.selection.to, link.create({ href: built.href }));
  } else return false;
  return kernel.dispatch(asPaste(askForEmbeds(tr, deps.policy), origin));
}

function asPaste(tr: Transaction, origin: "paste" | "drop"): Transaction {
  closeHistory(tr);
  return tr
    .setMeta("paste", true)
    .setMeta("uiEvent", origin)
    .setMeta(SOURCE_META, origin)
    .scrollIntoView();
}

/** Dropped images stand beside the block they were dropped on; its words are never cut in two (EC-MED-04). */
function applyBeside(deps: PasteDeps, kernel: Kernel, slice: Slice): boolean {
  let done = false;
  const { content } = applySliceHook(deps, kernel.state.schema, slice, "drop") ?? slice;
  insertBlocks(content.content, { before: deps.inFront?.() ?? false, dropped: true })(
    kernel.state,
    (tr) => {
      done = kernel.dispatch(asPaste(tr, "drop"));
    },
  );
  return done;
}

/**
 * What a paste means here. A dropped picture is a block of its own, so a heading or inline code under the pointer does not
 * turn it into its address; only a code block does.
 */
function planHere(
  kernel: Kernel,
  job: {
    readonly payload: ClipboardPayload;
    readonly target: PasteTarget;
    readonly options: PasteOptions;
    readonly literal: boolean;
    readonly origin: "paste" | "drop";
  },
): { readonly plan: PastePlan; readonly target: PasteTarget } {
  const { payload, target, options, literal, origin } = job;
  if (origin === "drop" && target.singleBlock !== true) {
    const plainOnly = kernel.state.selection.$from.parent.type.spec.code === true;
    const beside = { ...target, plainOnly, inlineOnly: false };
    const plan = planPaste(payload, beside, options, literal, origin);
    if (plan.kind === "images") return { plan, target: beside };
  }
  return { plan: planPaste(payload, target, options, literal, origin), target };
}

function applySliceHook(
  deps: PasteDeps,
  schema: import("../kernel/index.ts").Schema,
  slice: import("../kernel/index.ts").Slice,
  origin: "paste" | "drop",
): import("../kernel/index.ts").Slice | null {
  const hooks = deps.settings.hooks;
  const k = deps.kernel();
  if (!hooks?.transformPastedSlice || !k) return null;
  const ctx: PasteHookContext = { origin, target: describeTarget(k.state, deps.features) };
  const out = guarded(
    deps,
    () => hooks.transformPastedSlice?.(toPasteSlice(slice), ctx),
    undefined,
  );
  return out ? fromPasteSlice(schema, out) : null;
}

/** Read what a paste would do without applying it (planning is pure; building reads `state` only). */
export function runPaste(
  deps: PasteDeps,
  payload: ClipboardPayload,
  origin: "paste" | "drop" = "paste",
  literal = false,
  rehost = true,
): PasteOutcome {
  const kernel = deps.kernel();
  const document = deps.env.document;
  if (!kernel || !document?.defaultView) return { handled: false, handledBy: "none", notes: [] };
  if (deps.guard.mode !== "edit" || !kernel.tiptap.isEditable) {
    deps.notice("paste.blocked", deps.t.t("paste.blocked"), "warning");
    return handled("blocked");
  }
  const there = describeTarget(kernel.state, deps.features);
  const options = optionsOf(deps.settings, there);
  const ctx: PasteHookContext = { origin, target: there };
  const hooks = deps.settings.hooks;
  const own = there.plainOnly && payload.satrain ? parseSatrainClipboard(payload.satrain) : null;
  const copied = own && sliceFromJSON(kernel.state.schema, own.slice);
  // In code every line of a copied block is a line, without the blank ones that part paragraphs in plain text.
  const plain = copied ? sliceText(copied, "\n") : payload.text;
  const text =
    plain !== undefined && hooks?.transformPastedText
      ? guarded(deps, () => hooks.transformPastedText?.(plain, ctx) ?? plain, plain)
      : plain;
  const html =
    payload.html !== undefined && hooks?.transformPastedHTML
      ? guarded(
          deps,
          () => hooks.transformPastedHTML?.(payload.html ?? "", ctx) ?? payload.html,
          payload.html,
        )
      : payload.html;
  const effective: ClipboardPayload = {
    ...payload,
    ...(text !== undefined ? { text } : {}),
    ...(html !== undefined ? { html } : {}),
  };
  const { plan, target } = planHere(kernel, {
    payload: effective,
    target: there,
    options,
    literal,
    origin,
  });
  const decision = deps.policy.check({
    action: origin === "drop" ? "drop" : "paste",
    detail: plan.kind,
  });
  if (decision !== true) {
    deps.notice("paste.denied", deps.t.t("paste.denied"), "warning");
    return handled("denied");
  }
  if (plan.kind === "files") return handled("files");
  if (plan.kind === "too-large") {
    const mb = `${(plan.bytes / 1024 / 1024).toFixed(1)} MB`;
    deps.notice("paste.tooLarge", deps.t.t("paste.tooLarge", { size: mb }), "warning");
    return handled("too-large");
  }
  // Copied blocks without words (a divider) mean nothing in code; the browser must not try either.
  if (plan.kind === "none" && target.plainOnly && payload.satrain) return handled("nothing");
  if (plan.kind === "none") return { handled: false, handledBy: "none", notes: [] };
  if (plan.kind === "images" && rehost && options.rehostImages && deps.rehost) {
    // EC-MED-04: copy into storage; whatever cannot be fetched comes back as plain image-URL blocks at the drop point.
    const at = kernel.state.selection.from;
    deps.rehost(plan.urls, (failed) => {
      const k = deps.kernel();
      if (!k) return;
      k.dispatch(
        k.state.tr.setSelection(
          TextSelection.near(k.state.doc.resolve(Math.min(at, k.state.doc.content.size))),
        ),
      );
      runPaste(deps, { text: failed.join("\n") }, origin, false, false);
    });
    return handled("images-rehost");
  }
  return build(deps, kernel, document, { plan, target, options, effective, origin });
}

/** Build the slice for a plan and apply it. */
function build(
  deps: PasteDeps,
  kernel: Kernel,
  document: Document,
  job: {
    readonly plan: PastePlan;
    readonly target: PasteTarget;
    readonly options: PasteOptions;
    readonly effective: ClipboardPayload;
    readonly origin: "paste" | "drop";
  },
): PasteOutcome {
  const { plan, target, options, effective, origin } = job;
  const built = buildSlice({
    plan,
    state: kernel.state,
    target,
    options,
    document,
    editorId: deps.editorId,
    fallbackHtml: effective.html,
    fallbackText: effective.text,
    markdownToDoc: deps.markdownToDoc,
    sanitize: (slice, keep) =>
      sanitizeSlice(kernel.state.schema, slice, deps.normalizeBlocks, keep),
  });
  if (built.kind === "refused") {
    deps.notice("paste.tableTooLarge", deps.t.t("paste.tableTooLarge"), "warning");
    return handled(built.by);
  }
  if (built.kind === "nothing") return { handled: false, handledBy: built.by, notes: built.notes };
  const beside = plan.kind === "images" && built.kind === "slice" ? built.slice : null;
  if (!(beside ? applyBeside(deps, kernel, beside) : apply(deps, kernel, built, origin))) {
    deps.notice("paste.blocked", deps.t.t("paste.blocked"), "warning");
    return handled(built.by, built.notes);
  }
  for (const note of built.notes) {
    const key = NOTICE_FOR[note];
    if (key) deps.notice(key, deps.t.t(key), "info");
  }
  return handled(built.by, built.notes);
}
