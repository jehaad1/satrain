import type { IconName } from "../ui/icon.tsx";
import type { BlockItem } from "./catalog.ts";

type DatabaseKind = "table" | "board" | "calendar" | "gallery" | "timeline" | "chart";
const DATABASE_KINDS: readonly {
  readonly kind: DatabaseKind;
  readonly label: BlockItem["label"];
  readonly icon: IconName;
  readonly keywords: readonly string[];
}[] = [
  {
    kind: "table",
    label: "block.database",
    icon: "database",
    keywords: ["database", "table", "db", "spreadsheet", "data"],
  },
  {
    kind: "board",
    label: "block.databaseBoard",
    icon: "board",
    keywords: ["board", "kanban", "database", "status"],
  },
  {
    kind: "calendar",
    label: "block.databaseCalendar",
    icon: "calendar",
    keywords: ["calendar", "database", "dates", "schedule", "month"],
  },
  {
    kind: "gallery",
    label: "block.databaseGallery",
    icon: "gallery",
    keywords: ["gallery", "database", "cards", "grid"],
  },
  {
    kind: "timeline",
    label: "block.databaseTimeline",
    icon: "timeline",
    keywords: ["timeline", "gantt", "database", "roadmap"],
  },
  {
    kind: "chart",
    label: "block.databaseChart",
    icon: "chart",
    keywords: ["chart", "graph", "database", "bar", "pie", "analytics"],
  },
];

/**
 * Slash items that create a database through the host's adapter (`editor.databases.provider`, installed by
 * `<DatabaseBlocks>`), then insert the reference block. Hidden when no provider is installed. The catalogue asks
 * `withAllMessages()` for their labels.
 */
export function databaseItems(): readonly BlockItem[] {
  return DATABASE_KINDS.map((d) => ({
    id: d.kind === "table" ? "database" : `database-${d.kind}`,
    feature: "database",
    label: d.label,
    icon: d.icon,
    keywords: d.keywords,
    available: (e) => e.databases.provider !== null,
    run: (e) => {
      const provider = e.databases.provider;
      if (!provider) return false;
      void provider
        .create({ view: d.kind })
        .then(({ databaseId, viewId = null }) => {
          e.commands.insertBlock("database", { databaseId, viewId });
          return databaseId;
        })
        // Its name is what is typed next, wherever the caret would go: at the end of a page that is the line after it.
        // Views that are here already may have opened the field of the name by now; selecting would close it.
        .then((id) => {
          const block = e.databases.list().find((h) => h.attrs().databaseId === id);
          if (!block?.element.matches(":focus-within")) block?.select();
        })
        .catch((error: unknown) => e.diagnostics.report(error));
      return true;
    },
  }));
}
