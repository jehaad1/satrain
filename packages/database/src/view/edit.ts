import type { FilterGroup, View } from "../model.ts";
import { finished } from "./filter-ui.ts";

const key = (v: View): string => JSON.stringify({ ...v, filter: undefined, sort: undefined });
const some = (f: FilterGroup | undefined): FilterGroup | null =>
  f && f.items.length > 0 ? f : null;
const volatile = (v: View): string =>
  JSON.stringify([some(v.filter), v.sort?.length ? v.sort : null]);
/** A condition nobody finished changes nothing yet. */
const settled = (v: View): View => (v.filter ? { ...v, filter: finished(v.filter) } : v);

/** What to do with an edited view. */
export interface ViewEditPlan {
  /** Save this view through the adapter (structural settings, for viewers who may edit views). */
  readonly persist: View | null;
  /** Keep this view as the viewer's private working copy (`null` = identical to the saved one). */
  readonly draft: View | null;
}

/**
 * Decide where a view edit goes. Layout settings (fields, widths, grouping, summaries, config) are saved
 * for viewers who may edit views; filter and sort changes always stay a private draft until "Save to view"; viewers who
 * cannot edit views keep everything private.
 *
 * @example
 * applyViewEdit(saved, working, { ...working, sort: [{ field: "due", dir: "asc" }] }, true) // { persist: null, draft: … }
 * @since 0.1.0
 */
export function applyViewEdit(
  saved: View,
  working: View,
  next: View,
  canEdit: boolean,
): ViewEditPlan {
  if (!canEdit)
    return { persist: null, draft: JSON.stringify(next) === JSON.stringify(saved) ? null : next };
  if (key(next) !== key(working)) {
    const { filter: _f, sort: _s, ...rest } = next;
    const persist: View = {
      ...rest,
      ...(saved.filter ? { filter: saved.filter } : {}),
      ...(saved.sort ? { sort: saved.sort } : {}),
    };
    return { persist, draft: volatile(next) === volatile(persist) ? null : next };
  }
  return { persist: null, draft: volatile(next) === volatile(saved) ? null : next };
}

/** Is the working copy different from the saved view (shows "Save to view / Reset")? */
export const isDirty = (saved: View, working: View, canEdit: boolean): boolean =>
  volatile(settled(saved)) !== volatile(settled(working)) ||
  (!canEdit && key(saved) !== key(working));
