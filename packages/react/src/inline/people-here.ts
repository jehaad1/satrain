import type { SatrainEditor } from "@satrain/core";
import { fold } from "../blocks/catalog-search.ts";
import type { MentionDirectory, MentionRef } from "./inline-menu.tsx";

/** The people a document knows by itself: who is in it now, and who wrote a comment. */
export function peopleHere(editor: SatrainEditor): MentionDirectory {
  return {
    search(query) {
      const people = new Map<string, MentionRef>();
      for (const { id, name } of editor.sync?.presence?.users.getSnapshot() ?? [])
        people.set(id, { id, label: name });
      for (const thread of editor.comments.store?.threads.getSnapshot() ?? [])
        for (const { author } of thread.comments)
          if (author?.name && !people.has(author.id))
            people.set(author.id, { id: author.id, label: author.name });
      const wanted = fold(query.trim());
      return Promise.resolve(
        [...people.values()].filter((one) => fold(one.label).includes(wanted)),
      );
    },
  };
}
