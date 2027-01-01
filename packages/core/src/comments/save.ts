import { SatrainError } from "../internal/errors.ts";
import type { JSONObject } from "../internal/json.ts";
import { err, ok, type Result } from "../internal/result.ts";
import type { ProseNode } from "../kernel/index.ts";
import type { CommentStore, Thread, ThreadAnchor, ThreadId, ThreadRange } from "./types.ts";

/** Id of the block (a node with an `id`) that contains `pos`, or `null`. */
function blockIdAt(doc: ProseNode, pos: number): string | null {
  const $pos = doc.resolve(Math.max(0, Math.min(doc.content.size, pos)));
  for (let depth = $pos.depth; depth > 0; depth--) {
    const id = $pos.node(depth).attrs["id"];
    if (typeof id === "string") return id;
  }
  return null;
}

/** A short snapshot of the commented text (for the orphan list). */
function quoteOf(doc: ProseNode, ranges: readonly ThreadRange[], max = 200): string {
  const text = ranges
    .map(({ from, to }) => doc.textBetween(from, to, " "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** A comment to save: what it is about was read when it was asked for. */
export interface NewThread {
  readonly store: CommentStore | null;
  readonly allowed: boolean;
  readonly doc: ProseNode | undefined;
  readonly picked: ThreadAnchor | readonly ThreadRange[] | null;
  readonly body: JSONObject;
  /** It is in the store: mark its words where they are now, and tell the others. */
  readonly onSaved: (id: ThreadId) => void;
}

/** Store first; its words are marked after that. */
export async function saveThread(at: NewThread): Promise<Result<Thread>> {
  const { store, doc, picked } = at;
  if (!store)
    return err(
      new SatrainError("E_UNSUPPORTED", "No comment store: pass `comments` to createEditor."),
    );
  if (!doc || !at.allowed)
    return err(new SatrainError("E_POLICY", "Commenting is not allowed right now."));
  if (!picked)
    return err(new SatrainError("E_INVALID_ARGUMENT", "Select some text to comment on."));
  const anchor: ThreadAnchor =
    "kind" in picked
      ? picked
      : {
          kind: "text",
          blockId: blockIdAt(doc, picked[0]?.from ?? 0) ?? "",
          quote: quoteOf(doc, picked),
        };
  try {
    const thread = await store.create({ anchor, body: at.body });
    at.onSaved(thread.id);
    return ok(thread);
  } catch (error) {
    return unsaved(error);
  }
}

const unsaved = (cause: unknown): Result<never> =>
  err(new SatrainError("E_STORE", "The comment could not be saved.", undefined, { cause }));

/** Delete a thread from the store. */
export async function deleteThread(
  store: CommentStore | null,
  threadId: ThreadId,
  onDeleted: () => void,
): Promise<Result<true>> {
  if (!store) return err(new SatrainError("E_UNSUPPORTED", "No comment store."));
  try {
    await store.delete(threadId);
  } catch (cause) {
    return err(
      new SatrainError("E_STORE", "The thread could not be deleted.", undefined, { cause }),
    );
  }
  onDeleted();
  return ok(true);
}
