// The ids written in a view's `show` follow the facts: when an element's id changes, or the element
// is deleted, every view's `include` / `exclude` and `segments` change with it.
import type { Collection } from "@/model/draft";
import type { Filter, Show, View } from "@/shared/view";

/** The `show` lists holding ids of each collection. */
const FILTER: Partial<Record<Collection, "areas" | "devices" | "clouds">> = { areas: "areas", devices: "devices", clouds: "clouds" };

/**
 * `view` with `f` applied to every `show` list of `collection`'s ids; the same view if nothing
 * changed. A list left empty is kept: `include: { devices: [] }` still picks nothing.
 */
function mapIds(view: View, collection: Collection, f: (ids: string[]) => string[]): View {
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  let changed = false;
  const show: Show = { ...view.show };
  const field = FILTER[collection];
  if (field !== undefined) {
    for (const side of ["include", "exclude"] as const) {
      const ids = view.show[side]?.[field];
      if (ids === undefined) continue;
      const next = f(ids);
      if (same(ids, next)) continue;
      show[side] = { ...view.show[side], [field]: next } as Filter;
      changed = true;
    }
  }
  if (collection === "segments" && view.show.segments !== undefined) {
    const next = f(view.show.segments);
    if (!same(view.show.segments, next)) {
      show.segments = next;
      changed = true;
    }
  }
  return changed ? { ...view, show } : view;
}

/** `view` with `oldId` of `collection` renamed to `newId` in its `show` (kept free of duplicates). */
export function renameInShow(view: View, collection: Collection, oldId: string, newId: string): View {
  return mapIds(view, collection, (ids) => [...new Set(ids.map((x) => (x === oldId ? newId : x)))]);
}

/** `view` without `id` of `collection` in its `show` (the element was deleted). */
export function dropFromShow(view: View, collection: Collection, id: string): View {
  return mapIds(view, collection, (ids) => ids.filter((x) => x !== id));
}
