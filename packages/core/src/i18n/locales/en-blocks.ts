import { enDatabase } from "./en-database.ts";
import { join } from "./join.ts";

/** What tables, media, embeds, equations, toggles and the other larger blocks say in the first paint. */
const own = {
  "toggle.titlePlaceholder": "Toggle title",
  "block.toc": "Table of contents",
  "island.label": "Embedded note",
  "table.sortedAsc": "Sorted {count} rows by {column}, ascending",
  "table.sortedDesc": "Sorted {count} rows by {column}, descending",
  "table.sortedMixed": "Sorted {count} rows by {column} as text: the values are mixed",
  "table.sortBlocked": "This table has merged rows and can’t be sorted",
  "table.sortNothing": "There is nothing to sort here",
  "upload.denied": "Uploading isn’t allowed here.",
  "upload.failed": "Uploading “{name}” failed.",
  "upload.noUploader": "Pictures and files can’t be added here.",
  "media.loadFailed": "This couldn’t be loaded.",
  "media.loadFailed.image": "This picture didn’t load",
  "media.loadFailed.video": "This video didn’t load",
  "math.empty": "Empty equation",
  "embed.loading": "Loading",
  "embed.offline": "You’re offline. It loads when you’re back online.",
  "embed.failed": "This didn’t load.",
  "embed.blocked": "This site can’t be shown inside the note.",
  "embed.open": "Open on {site}",
  "media.caption": "Add a caption",
  "media.retry": "Try again",
  "media.play": "Play",
  "media.pause": "Pause",
  "media.seek": "Playback position",
  "upload.uploading": "Uploading…",
  "upload.error": "Upload failed",
  "upload.interrupted": "Upload interrupted",
  "bookmark.failed": "Couldn’t load a preview for that link.",
  "noteLink.untitled": "Untitled",
  "toggle.expand": "Expand",
  "toggle.collapse": "Collapse",
  "toc.empty": "Add headings to build the table of contents.",
} as const;

/** English words that come with the blocks they belong to: an editor without those never loads them. */
export const enBlocks: typeof own & typeof enDatabase = /* @__PURE__ */ join(own, enDatabase);
