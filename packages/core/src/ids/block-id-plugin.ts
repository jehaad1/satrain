import { nodesAround, touchedRanges } from "../internal/changed-ranges.ts";
import { ID_FIX, isRemote, isYSync } from "../internal/transactions.ts";
import {
  AttrStep,
  type EditorState,
  type KernelExtension,
  KernelExtensionBuilder,
  Plugin,
  PluginKey,
  type ProseNode,
  type Schema,
  type Transaction,
} from "../kernel/index.ts";
import { type NodeEdit, rewriteNodes } from "../schema/rewrite.ts";
import { fillerLike, isFillerId } from "../sync/fillers.ts";
import { formerId } from "./former-id.ts";
import { isBlockId } from "./generate.ts";

const COMPACT_AT = 512;

/**
 * id → occurrence-count index, persistent and cheap to "copy": a big immutable `base` plus a small `delta` of
 * recent changes. A transaction copies only the delta (≤ 512 entries), never the 50 000-entry map: keystroke cost
 * must not grow with document size. The delta is folded into a new base every `COMPACT_AT` entries.
 */
export class IdIndex {
  private readonly base: ReadonlyMap<string, number>;
  private readonly delta: ReadonlyMap<string, number>;

  /** @internal Use {@link blockIdKey} state; constructed by the plugin. */
  constructor(base: ReadonlyMap<string, number>, delta: ReadonlyMap<string, number>) {
    this.base = base;
    this.delta = delta;
  }

  /** How often `id` occurs (0 when absent). */
  get(id: string): number {
    return this.delta.get(id) ?? this.base.get(id) ?? 0;
  }

  /** Is `id` used in the document? */
  has(id: string): boolean {
    return this.get(id) > 0;
  }

  /** A new index with `counts` (absolute values) applied; entries equal to the current count are ignored. */
  edit(counts: ReadonlyMap<string, number>): IdIndex {
    const delta = new Map(this.delta);
    let changed = false;
    for (const [id, n] of counts) {
      if (n === this.get(id)) continue;
      changed = true;
      if (n === (this.base.get(id) ?? 0)) delta.delete(id);
      else delta.set(id, n);
    }
    if (!changed) return this;
    if (delta.size < COMPACT_AT) return new IdIndex(this.base, delta);
    const base = new Map(this.base);
    for (const [id, n] of delta) {
      if (n <= 0) base.delete(id);
      else base.set(id, n);
    }
    return new IdIndex(base, new Map());
  }
}

/** Plugin key: state is the id → occurrence-count index of the document. */
export const blockIdKey: PluginKey<IdIndex> = new PluginKey("satrainBlockIds");

/** Node-type names that carry an `id` attribute in `schema`. */
function idTypeNames(schema: Schema): Set<string> {
  const names = new Set<string>();
  for (const [name, type] of Object.entries(schema.nodes)) {
    if (type.spec.attrs && "id" in type.spec.attrs) names.add(name);
  }
  return names;
}

function forEachIdNode(
  doc: ProseNode,
  from: number,
  to: number,
  types: ReadonlySet<string>,
  cb: (node: ProseNode, pos: number) => void,
): void {
  nodesAround(doc, from, to, (node, pos) => {
    if (types.has(node.type.name)) cb(node, pos);
    return true;
  });
}

interface InRange {
  readonly pos: number;
  readonly id: string | null;
}

/** Gather idable nodes inside the changed ranges of `trs` in the final document, in document order. */
function changedNodes(
  trs: readonly Transaction[],
  state: EditorState,
  types: ReadonlySet<string>,
): InRange[] {
  const found = new Map<number, string | null>();
  for (const [from, to] of touchedRanges(trs))
    forEachIdNode(state.doc, from, to, types, (node, pos) => {
      const id = node.attrs["id"];
      found.set(pos, typeof id === "string" ? id : null);
    });
  return [...found].sort((a, b) => a[0] - b[0]).map(([pos, id]) => ({ pos, id }));
}

interface IdFix {
  readonly pos: number;
  readonly id: string;
}

/** So many blocks get their id one by one: each step leaves every place where it was, and touches nobody's words. */
const ONE_BY_ONE = 100;

/**
 * Apply id assignments. Few fixes use cheap attribute steps; many fixes (large pastes) rebuild the smallest
 * enclosing sibling range in ONE step (`rewriteNodes`) instead of O(n²) per-node steps.
 */
function applyIdFixes(tr: Transaction, fixes: readonly IdFix[]): void {
  if (fixes.length <= ONE_BY_ONE) {
    for (const fix of fixes) tr.setNodeAttribute(fix.pos, "id", fix.id);
    return;
  }
  const edits = new Map<number, NodeEdit>(
    fixes.map(
      (f) =>
        [
          f.pos,
          (node: ProseNode) =>
            node.type.create({ ...node.attrs, id: f.id }, node.content, node.marks),
        ] as const,
    ),
  );
  rewriteNodes(tr, edits);
}

/** Build the block-id plugin: O(changed ranges); ids are assigned synchronously in the same transaction cycle. */
export function createBlockIdPlugin(newId: () => string): Plugin<IdIndex> {
  let types: Set<string> | null = null;
  const typesFor = (schema: Schema): Set<string> => {
    types ??= idTypeNames(schema);
    return types;
  };

  return new Plugin<IdIndex>({
    key: blockIdKey,
    state: {
      init(_config, state) {
        const counts = new Map<string, number>();
        const t = typesFor(state.schema);
        state.doc.descendants((node) => {
          const id = node.attrs["id"];
          if (t.has(node.type.name) && typeof id === "string")
            counts.set(id, (counts.get(id) ?? 0) + 1);
          return true;
        });
        return new IdIndex(counts, new Map());
      },
      apply(tr, index, _oldState, newState) {
        if (!tr.docChanged) return index;
        const t = typesFor(newState.schema);
        const work = new Map<string, number>();
        const bump = (id: unknown, by: number): void => {
          if (typeof id === "string")
            work.set(id, Math.max(0, (work.get(id) ?? index.get(id)) + by));
        };
        for (let i = 0; i < tr.steps.length; i++) {
          const map = tr.steps[i]?.getMap();
          const before = tr.docs[i];
          const after = i + 1 < tr.docs.length ? tr.docs[i + 1] : tr.doc;
          if (!map || !before || !after) continue;
          const step = tr.steps[i];
          if (step instanceof AttrStep) {
            // Attribute steps do not move positions (empty StepMap): account for the id change explicitly.
            const pos = (step as unknown as { pos: number }).pos; // as-ok: AttrStep.pos is a documented field
            const was = before.nodeAt(pos)?.attrs["id"];
            const now = after.nodeAt(pos)?.attrs["id"];
            if (was !== now) {
              bump(was, -1);
              bump(now, 1);
            }
            continue;
          }
          // A node overlapping SEVERAL ranges of one step (a wrapper dropped by `liftListItem`, a ReplaceAroundStep) is
          // one node: count it once per document, or the index drifts and later duplicates go undetected.
          const seen = new Set<string>();
          const count = (doc: ProseNode, from: number, to: number, by: 1 | -1): void =>
            forEachIdNode(doc, from, to, t, (node, pos) => {
              const key = `${by}:${pos}`;
              if (!seen.has(key)) bump(node.attrs["id"], by);
              seen.add(key);
            });
          map.forEach((oldStart, oldEnd, newStart, newEnd) => {
            count(before, oldStart, oldEnd, -1);
            count(after, newStart, newEnd, 1);
          });
        }
        return index.edit(work);
      },
    },
    appendTransaction(trs, oldState, newState) {
      if (!trs.some((tr) => tr.docChanged)) return null;
      // Remote transactions already carry the originating client's ids: never ASSIGN here (docs/internals/collaboration.md §3.1), but a hole or a duplicate
      // they introduce (two clients wrapping/pasting the same block) is still repaired so ids stay unique (`sync/repairs.ts` makes it a change of its own).
      const remoteOnly = trs.every(isRemote);
      const t = typesFor(newState.schema);
      const index = blockIdKey.getState(newState);
      if (!index) return null;
      const nodes = changedNodes(trs, newState, t);
      if (nodes.length === 0) return null;
      const inRange = new Map<string, number>();
      for (const n of nodes) if (n.id) inRange.set(n.id, (inRange.get(n.id) ?? 0) + 1);
      const claimed = new Map<string, number>();
      const fixes: Array<{ pos: number; id: string }> = [];
      const used = new Set<string>();
      /** Two editors filled one hole in a table: those cells are one, and are joined before they get names of their own. */
      let twice = false;
      const fresh = (make = newId): string => {
        let id = make();
        while (index.has(id) || used.has(id)) id = make();
        used.add(id);
        return id;
      };
      for (const n of nodes) {
        const valid = n.id !== null && isBlockId(n.id);
        if (!valid) {
          // A merge of two changes can leave a block without an id, and there nobody else is about to give it one.
          if (remoteOnly && !trs.some(isYSync)) continue;
          const former = formerId(trs, n.pos);
          const free = former !== null && !index.has(former) && !used.has(former);
          if (free) used.add(former);
          fixes.push({ pos: n.pos, id: free ? former : fresh() });
          continue;
        }
        const id = n.id as string; // as-ok: validated above
        // It was there twice before: two people moved one block at once, and their repair is on its way. With another
        // name, because I write in it or break it in two just now, it would stay twice. Only what is more than that goes.
        const was = blockIdKey.getState(oldState)?.get(id) ?? 0;
        const outside = index.get(id) - (inRange.get(id) ?? 0);
        const stay = claimed.get(id) ?? 0;
        if (outside + stay < Math.max(1, was)) claimed.set(id, stay + 1);
        else {
          const isFilled = isFillerId(id);
          // (Still one that a repair made, and not one that somebody put there: it can go when nobody needs it.)
          fixes.push({ pos: n.pos, id: fresh(isFilled ? () => fillerLike(newId()) : newId) });
          twice ||= isFilled;
        }
      }
      if (fixes.length === 0) return null;
      const tr = newState.tr.setMeta(ID_FIX, twice ? "later" : true);
      applyIdFixes(tr, fixes);
      // Any step clears stored marks (PM); id repair must not cancel "bold continues" after Enter.
      if (newState.storedMarks) tr.setStoredMarks(newState.storedMarks);
      carryInputRuleUndo(trs, tr);
      return tr;
    },
  });
}

/**
 * An input rule (`# `, `**x**`) records how to undo itself in transaction meta, and the engine drops that record when
 * a later transaction changes the document. Id assignment is such a transaction, so carry the record over: Backspace
 * right after a rule must still revert it (EC-INP-01).
 */
function carryInputRuleUndo(source: readonly Transaction[], target: Transaction): void {
  for (const tr of source) {
    const meta = (tr as unknown as { meta?: Record<string, unknown> }).meta; // as-ok: engine-internal record
    if (!meta) continue;
    for (const [key, value] of Object.entries(meta)) {
      if (
        value &&
        typeof value === "object" &&
        "transform" in value &&
        "from" in value &&
        "to" in value
      ) {
        target.setMeta(key, value);
      }
    }
  }
}

/** A transaction that assigns ids to every idable node lacking a valid/unique one (initial load repair). */
export function repairIdsTransaction(state: EditorState, newId: () => string): Transaction | null {
  const types = idTypeNames(state.schema);
  const seen = new Set<string>();
  const fixes: Array<{ pos: number; id: string }> = [];
  const pending: Array<{ pos: number }> = [];
  state.doc.descendants((node, pos) => {
    if (!types.has(node.type.name)) return true;
    const id = node.attrs["id"];
    if (typeof id === "string" && isBlockId(id) && !seen.has(id)) seen.add(id);
    else pending.push({ pos });
    return true;
  });
  for (const { pos } of pending) {
    let id = newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    fixes.push({ pos, id });
  }
  if (fixes.length === 0) return null;
  const tr = state.tr;
  applyIdFixes(tr, fixes);
  return tr.setMeta("addToHistory", false);
}

/** Engine extension wrapping the plugin. */
export function blockIdExtension(newId: () => string): KernelExtension {
  return KernelExtensionBuilder.create({
    name: "satrainBlockIds",
    priority: 1000,
    addProseMirrorPlugins() {
      return [createBlockIdPlugin(newId)];
    },
  });
}
