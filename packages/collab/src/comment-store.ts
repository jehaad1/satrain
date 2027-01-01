import {
  type Comment,
  type CommentAction,
  type CommentStore,
  createStore,
  type JSONObject,
  type Thread,
  type ThreadAnchor,
  type UserRef,
} from "@satrain/core";
import * as Y from "yjs";

/** Options of {@link yjsCommentStore}. */
export interface YjsCommentStoreOptions {
  /** The document the comments travel in: the one of the page, or one of their own. */
  readonly doc: Y.Doc;
  /** The acting person, author of new comments. */
  readonly user: UserRef;
  /**
   * Permission gate. Default: everybody may write, answer and resolve; only authors edit and delete their comments.
   * It decides what the screen offers. A server that must forbid something has to check the changes itself.
   */
  readonly can?: (action: CommentAction, thread?: Thread, comment?: Comment) => boolean;
  /** Is this author the acting person? For a guest who had another id before a reload. */
  readonly isMine?: (authorId: string) => boolean;
  readonly clock?: () => number;
}

/** A {@link CommentStore} that is shared like the text. */
export interface YjsCommentStore extends CommentStore {
  react(threadId: string, commentId: string, emoji: string, on: boolean): Promise<void>;
  destroy(): void;
}

const newId = (): string => {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  return `th_${Array.from(bytes, (b) => (b % 36).toString(36)).join("")}`;
};

// What is read here was written by other people's browsers: whatever has not the right shape is left out.
const isObject = (value: unknown): value is JSONObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);
const time = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function readAnchor(value: unknown): ThreadAnchor | null {
  if (!isObject(value)) return null;
  const { kind, blockId, quote } = value;
  if (kind === "page") return { kind };
  if (typeof blockId !== "string") return null;
  if (kind === "block") return { kind, blockId };
  return kind === "text" ? { kind, blockId, quote: typeof quote === "string" ? quote : "" } : null;
}

function readPerson(id: string, value: unknown): UserRef | null {
  if (!isObject(value)) return null;
  const name = text(value["name"]);
  const color = text(value["color"]);
  const avatarUrl = text(value["avatarUrl"]);
  if (!name) return null;
  return { id, name, ...(color ? { color } : {}), ...(avatarUrl ? { avatarUrl } : {}) };
}

/** Emoji and person in one key, so that two people who react at the same moment both count. */
const REACTION = "reaction:";
const reactionKey = (emoji: string, user: string): string =>
  REACTION + JSON.stringify([emoji, user]);

function readReactions(item: Y.Map<unknown>): Record<string, string[]> | null {
  const out = new Map<string, string[]>();
  for (const key of [...item.keys()].sort()) {
    if (!key.startsWith(REACTION)) continue;
    try {
      const pair: unknown = JSON.parse(key.slice(REACTION.length));
      const [emoji, user] = Array.isArray(pair) ? (pair as readonly unknown[]) : []; // as-ok: checked in the next line
      if (typeof emoji === "string" && typeof user === "string")
        out.set(emoji, [...(out.get(emoji) ?? []), user]);
    } catch {
      // not a key of ours
    }
  }
  return out.size > 0 ? Object.fromEntries(out) : null;
}

/**
 * Comments in a Yjs document: threads, answers, edits, reactions and resolving reach everybody like the text does, are
 * kept on the device and merge after work offline. A room (`useRoom`) brings one along; use this one for a document or
 * a provider of your own.
 *
 * An answer written while somebody else deletes the thread is not lost: the thread comes back with that answer.
 * @example
 * ```ts
 * import { yjsCommentStore } from "@satrain/collab";
 * import * as Y from "yjs";
 *
 * const doc = new Y.Doc();
 * const comments = yjsCommentStore({ doc, user: { id: "u1", name: "Sara" } });
 * ```
 * @since 0.1.0
 */
export function yjsCommentStore(options: YjsCommentStoreOptions): YjsCommentStore {
  const { doc, user } = options;
  const clock = options.clock ?? Date.now;
  const isMine = (id: string): boolean => id === user.id || options.isMine?.(id) === true;
  const all = doc.getMap<unknown>("satrain-comments");
  const people = doc.getMap<unknown>("satrain-comment-people");
  /** Threads that did not change keep their identity: a card is drawn again only when its thread changed. */
  const known = new Map<string, Thread | null>();

  const readComment = (item: unknown): Comment | null => {
    if (!(item instanceof Y.Map)) return null;
    const [id, authorId, body] = [
      text(item.get("id")),
      text(item.get("authorId")),
      item.get("body"),
    ];
    const createdAt = time(item.get("createdAt"));
    if (!id || !authorId || createdAt === null || !isObject(body)) return null;
    const editedAt = time(item.get("editedAt"));
    const author = readPerson(authorId, people.get(authorId));
    const reactions = readReactions(item);
    return {
      id,
      authorId,
      body,
      createdAt,
      ...(author ? { author } : {}),
      ...(editedAt !== null ? { editedAt } : {}),
      ...(reactions ? { reactions } : {}),
    };
  };
  const readThread = (id: string): Thread | null => {
    const entry = all.get(id);
    if (!(entry instanceof Y.Map)) return null;
    const anchor = readAnchor(entry.get("anchor"));
    const createdAt = time(entry.get("createdAt"));
    const list = entry.get("comments");
    if (!anchor || createdAt === null || !(list instanceof Y.Array)) return null;
    const comments = list.toArray().flatMap((item) => readComment(item) ?? []);
    if (comments.length === 0) return null;
    const resolved = entry.get("resolved");
    const by = isObject(resolved) ? text(resolved["by"]) : null;
    const at = isObject(resolved) ? time(resolved["at"]) : null;
    return {
      id,
      anchor,
      comments,
      createdAt,
      resolved: isObject(resolved),
      ...(by ? { resolvedBy: by } : {}),
      ...(at !== null ? { resolvedAt: at } : {}),
    };
  };
  const read = (): readonly Thread[] => {
    const out: Thread[] = [];
    for (const id of all.keys()) {
      if (!known.has(id)) known.set(id, readThread(id));
      const thread = known.get(id);
      if (thread) out.push(thread);
    }
    return out.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  };
  const threads = createStore<readonly Thread[]>(read());

  const onThreads = (events: readonly Y.YEvent<Y.AbstractType<unknown>>[]): void => {
    for (const event of events) {
      const id = event.path[0];
      if (typeof id === "string") known.delete(id);
      else for (const key of event.changes.keys.keys()) known.delete(key);
    }
    threads.set(read());
  };
  const onPeople = (): void => {
    known.clear();
    threads.set(read());
  };
  all.observeDeep(onThreads);
  people.observe(onPeople);

  const commentsOf = (threadId: string): Y.Array<unknown> => {
    const entry = all.get(threadId);
    const list = entry instanceof Y.Map ? entry.get("comments") : null;
    if (!(list instanceof Y.Array)) throw new Error(`Unknown thread ${threadId}`);
    return list;
  };
  const indexOf = (list: Y.Array<unknown>, commentId: string): number =>
    list.toArray().findIndex((item) => item instanceof Y.Map && item.get("id") === commentId);
  const commentOf = (threadId: string, commentId: string): Y.Map<unknown> => {
    const list = commentsOf(threadId);
    const item = list.get(Math.max(0, indexOf(list, commentId)));
    if (!(item instanceof Y.Map) || item.get("id") !== commentId)
      throw new Error(`Unknown comment ${commentId}`);
    return item;
  };
  /** Name and color go beside the comments, once for each person: they are needed when the author is away. */
  const introduce = (): void => {
    const now = readPerson(user.id, people.get(user.id));
    if (now?.name === user.name && now.color === user.color && now.avatarUrl === user.avatarUrl)
      return;
    const { name, color, avatarUrl } = user;
    people.set(user.id, {
      name,
      ...(color ? { color } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
    });
  };
  const written = (body: JSONObject): { id: string; item: Y.Map<unknown> } => {
    const id = newId();
    const item = new Y.Map<unknown>(
      Object.entries({ id, authorId: user.id, body, createdAt: clock() }),
    );
    return { id, item };
  };
  const threadNow = (id: string): Thread => {
    const thread = threads.getSnapshot().find((t) => t.id === id);
    if (!thread) throw new Error(`Unknown thread ${id}`);
    return thread;
  };

  return {
    threads,
    can(action, thread, comment) {
      if (options.can) return options.can(action, thread, comment);
      if ((action !== "edit" && action !== "delete") || !thread) return true;
      return comment ? isMine(comment.authorId) : thread.comments.every((c) => isMine(c.authorId));
    },
    async create({ anchor, body }) {
      const id = newId();
      doc.transact(() => {
        introduce();
        const entry = new Y.Map<unknown>();
        const list = new Y.Array<unknown>();
        list.push([written(body).item]);
        entry.set("anchor", anchor);
        entry.set("createdAt", clock());
        entry.set("comments", list);
        all.set(id, entry);
      });
      return threadNow(id);
    },
    async reply(threadId, body) {
      const { id, item } = written(body);
      const list = commentsOf(threadId);
      doc.transact(() => {
        introduce();
        list.push([item]);
      });
      const comment = threadNow(threadId).comments.find((c) => c.id === id);
      if (!comment) throw new Error(`Unknown comment ${id}`);
      return comment;
    },
    async edit(threadId, commentId, body) {
      const item = commentOf(threadId, commentId);
      doc.transact(() => {
        item.set("body", body);
        item.set("editedAt", clock());
      });
    },
    async delete(threadId, commentId) {
      const list = commentsOf(threadId);
      const at = commentId === undefined ? 0 : indexOf(list, commentId);
      if (at < 0) return; // somebody else was faster
      list.delete(at, commentId === undefined ? list.length : 1);
    },
    async resolve(threadId, resolved) {
      commentsOf(threadId);
      const entry = all.get(threadId);
      if (entry instanceof Y.Map)
        entry.set("resolved", resolved ? { by: user.id, at: clock() } : null);
    },
    async react(threadId, commentId, emoji, on) {
      const item = commentOf(threadId, commentId);
      if (on) item.set(reactionKey(emoji, user.id), true);
      else item.delete(reactionKey(emoji, user.id));
    },
    destroy() {
      all.unobserveDeep(onThreads);
      people.unobserve(onPeople);
    },
  };
}
