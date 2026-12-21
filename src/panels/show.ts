// Changing a view's `show` from the panel and the legend (spec show). Pure.
import type { Filter, LinkType, Show } from "@/shared/view";
import { isObject, items, str } from "@/model/draft";
import { DEVICE_ROLES } from "@/model/ops";

export type FilterKind = keyof Filter;
export const FILTER_KINDS: readonly FilterKind[] = ["roles", "areas", "devices", "clouds"];
export const LINK_TYPES: readonly LinkType[] = ["cable", "wireless", "carrier"];

/** What each condition can name: the roles, and the ids in the facts. */
export function choices(facts: unknown): Record<FilterKind, string[]> {
  const ids = (key: string) => [...new Set(items(facts, key).flatMap((x) => (isObject(x) && str(x.id) !== undefined ? [x.id as string] : [])))];
  return { roles: [...DEVICE_ROLES], areas: ids("areas"), devices: ids("devices"), clouds: ids("clouds") };
}

/** `filter` with `id` added to or removed from its `kind` (an empty kind is left out). */
export function toggled(filter: Filter | undefined, kind: FilterKind, id: string): Filter {
  const now = filter?.[kind] ?? [];
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  const out: Filter = { ...filter };
  if (next.length > 0) out[kind] = next;
  else delete out[kind];
  return out;
}

/** `show` with `include` or `exclude` set; an empty filter is left out (include: everything). */
export function withFilter(show: Show, which: "include" | "exclude", filter: Filter | undefined): Show {
  const out: Show = { ...show };
  if (filter && FILTER_KINDS.some((k) => filter[k] !== undefined)) out[which] = filter;
  else delete out[which];
  return out;
}

/** The link types drawn (none written: all). */
export const linksShown = (show: Show): readonly LinkType[] => show.links ?? LINK_TYPES;

/** `show` with a link type drawn or not; all of them is written as none. */
export function toggledLink(show: Show, type: LinkType): Show {
  const now = linksShown(show);
  const next = now.includes(type) ? now.filter((t) => t !== type) : LINK_TYPES.filter((t) => t === type || now.includes(t));
  const out: Show = { ...show };
  if (next.length === LINK_TYPES.length) delete out.links;
  else out.links = next;
  return out;
}

/** `show` with a segment's region drawn or not (the legend, spec S-5). */
export function toggledSegment(show: Show, id: string): Show {
  const now = show.segments ?? [];
  const next = now.includes(id) ? now.filter((s) => s !== id) : [...now, id];
  const out: Show = { ...show };
  if (next.length > 0) out.segments = next;
  else delete out.segments;
  return out;
}
