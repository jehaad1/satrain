/**
 * Operational-transform client primitives (`prosemirror-collab`), re-exported through the kernel seam so adapter code
 * never imports the engine directly.
 */
import { receiveTransaction, sendableSteps } from "prosemirror-collab";
import {
  type EditorState,
  Fragment,
  type ProseNode,
  ReplaceAroundStep,
  ReplaceStep,
  Slice,
  type Step,
  StepResult,
  type Transaction,
} from "./pm.ts";

export { collab, getVersion, sendableSteps } from "prosemirror-collab";

/** A step that was put in a place that did not take it as it was, and where its own places are now. */
interface Fitted {
  readonly step: ReplaceStep;
  /** Behind each part of what the step brings: how far it was from the start, and how far it is now. */
  readonly ends: readonly (readonly [was: number, now: number])[];
}

/** The same step for a line of another kind (code): what has no place there comes as its words, without marks. */
function fittedStep(
  step: Step,
  doc: ProseNode,
  wordsOf: (leaf: ProseNode) => string,
): Fitted | null {
  if (!(step instanceof ReplaceStep) || step.to > doc.content.size) return null;
  const { parent } = doc.resolve(step.from);
  if (!parent.inlineContent) return null;
  const ends: [number, number][] = [[0, 0]];
  const inLine = (words: Fragment): Fragment | null => {
    const parts: ProseNode[] = [];
    let [was, now] = [0, 0];
    for (const node of words.content) {
      if (!node.isInline) return null;
      const fits = node.isText || parent.type.contentMatch.matchType(node.type) !== null;
      const said = fits ? "" : wordsOf(node);
      if (!fits && !said) return null;
      const part = fits ? node : node.type.schema.text(said);
      parts.push(part.mark(parent.type.allowedMarks(node.marks)));
      was += node.nodeSize;
      now += part.nodeSize;
      ends.push([was, now]);
    }
    return Fragment.from(parts);
  };
  // Of several lines (a paste) the first one goes on in this line, and the others stay what they are.
  const firstLine = (content: Fragment, open: number): Fragment | null => {
    if (open === 0) return inLine(content);
    const block = content.firstChild;
    const inner = block && firstLine(block.content, open - 1);
    return inner && content.replaceChild(0, block.copy(inner));
  };
  const { content, openStart, openEnd } = step.slice;
  const fitted = firstLine(content, openStart);
  if (!fitted) return null;
  return {
    step: new ReplaceStep(step.from, step.to, new Slice(fitted, openStart, openEnd)),
    ends,
  };
}

/**
 * Does a step of ours still fit, now that others changed the page under it? A change around a line (a new heading) can
 * come out with its end before its start when somebody moved that line away. The engine puts it in all the same, then
 * throws when it works out how to take it back, and would do so at every try: this client would never sync again.
 */
function canBeTakenBack(step: Step, doc: ProseNode): boolean {
  if (step instanceof ReplaceAroundStep) {
    const { from, gapFrom, gapTo, to } = step;
    if (from > gapFrom || gapFrom > gapTo || gapTo > to) return false;
  }
  try {
    step.invert(doc);
    return true;
  } catch {
    return false;
  }
}

/** What the engine keeps of a change that is not confirmed. */
interface Unconfirmed {
  step: Step;
  inverted: Step;
}

/**
 * The change that brings steps of the server into this page, with this client's own put on top again. The engine leaves
 * out a step of ours that no longer fits: words with a mention in a line that somebody made code meanwhile. Here it
 * comes as words, at the same place.
 */
export function receiveSteps(
  state: EditorState,
  steps: readonly Step[],
  clientIds: readonly string[],
  clientId: string,
  wordsOf: (leaf: ProseNode) => string,
): Transaction {
  const { tr } = state;
  const other = clientIds.findIndex((id) => id !== clientId);
  const confirmed = other < 0 ? steps.length : other;
  const mine = Math.max(0, (sendableSteps(state)?.steps.length ?? 0) - confirmed);
  /** Steps before the first one of ours that is put on top: ours are taken back, then theirs come in. */
  let first = mine + steps.length - confirmed;
  const changed = new Map<Step, Step>();
  const apply = tr.maybeStep.bind(tr);
  tr.maybeStep = (step) => {
    const isTheirs = first-- > 0;
    if (!isTheirs && !canBeTakenBack(step, tr.doc)) return StepResult.fail("Its place is gone.");
    const done = apply(step);
    if (isTheirs || !done.failed) return done;
    const fitted = fittedStep(step, tr.doc, wordsOf);
    if (!fitted) return done;
    const again = apply(fitted.step);
    const map = tr.mapping.maps.at(-1);
    if (again.failed || !map) return done;
    changed.set(step, fitted.step);
    // A later step finds its place in what this one brought: behind a part that grew, all is that much further.
    const recover = (value: number): number => {
      const offset = Math.floor(value / 2 ** 16);
      const [was, now] = fitted.ends.findLast((end) => end[0] <= offset) ?? [0, 0];
      return fitted.step.from + now + offset - was;
    };
    Object.assign(map, { recover });
    return again;
  };
  const page: EditorState = Object.create(state, { tr: { value: tr } });
  receiveTransaction(page, steps, clientIds);
  Reflect.deleteProperty(tr, "maybeStep");
  if (changed.size > 0) {
    const { unconfirmed }: { unconfirmed: Unconfirmed[] } = tr.getMeta("collab$");
    const start = tr.steps.length - unconfirmed.length;
    unconfirmed.forEach((one, i) => {
      const step = changed.get(one.step);
      const doc = tr.docs[start + i];
      if (step && doc) Object.assign(one, { step, inverted: step.invert(doc) });
    });
  }
  return tr;
}
