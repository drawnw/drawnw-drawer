// A view file, as `parse` reads it (a JSON value), -> the drawer's view. Reading is lenient:
// whatever is not usable is left out, as checking is left to drawnw-core.
import type { Filter, LinkType, Show, View } from "@/shared/view";
import { arr, isObject, str } from "@/model/draft";
import { keyOfRef } from "./cells";

/** The version written in view files (spec drawnw-layout). */
export const LAYOUT_VERSION = "0.4.0";

/** True for a drawnw-layout file: it says so at the top (not by its file name, spec). */
export function isViewValue(value: unknown): boolean {
  return isObject(value) && "drawnwLayout" in value;
}

const LINK_TYPES: readonly LinkType[] = ["cable", "wireless", "carrier"];
const isIndex = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const strings = (v: unknown) => [...new Set(arr(v).flatMap((s) => (str(s) !== undefined ? [s as string] : [])))];

export function readFilter(v: unknown): Filter | undefined {
  if (!isObject(v)) return undefined;
  const f: Filter = {};
  for (const k of ["roles", "areas", "devices", "clouds"] as const) {
    if (k in v) f[k] = strings(v[k]);
  }
  return f;
}

export function readShow(v: unknown): Show {
  if (!isObject(v)) return {};
  const show: Show = {};
  const include = readFilter(v.include);
  const exclude = readFilter(v.exclude);
  if (include) show.include = include;
  if (exclude) show.exclude = exclude;
  if ("segments" in v) show.segments = strings(v.segments);
  if ("links" in v) show.links = strings(v.links).filter((t): t is LinkType => (LINK_TYPES as readonly string[]).includes(t));
  return show;
}

/** The view in a drawnw-layout file's value (with its text, if known). `id` tells views apart in the drawer. */
export function readView(value: unknown, id: string, text?: string): View {
  const v = isObject(value) ? value : {};
  const cells = arr(v.layout).flatMap((c) => {
    const key = keyOfRef(c);
    return key !== undefined && isObject(c) && isIndex(c.row) && isIndex(c.column) ? [{ key, cell: { row: c.row, column: c.column } }] : [];
  });
  return {
    id,
    ...(text !== undefined ? { file: { text, value } } : {}),
    drawnwLayout: str(v.drawnwLayout) ?? LAYOUT_VERSION,
    source: str(v.source) ?? "",
    kind: str(v.kind) ?? "diagram",
    title: str(v.title) ?? "",
    show: readShow(v.show),
    cells,
  };
}

/**
 * A new view of `source` of kind `kind`: its `show` is `show` (none: everything a diagram draws),
 * no cells (every frame is arranged automatically).
 */
export function newView(id: string, source: string, title: string, kind = "diagram", show: Show = {}): View {
  return { id, drawnwLayout: LAYOUT_VERSION, source, kind, title, show, cells: [] };
}
