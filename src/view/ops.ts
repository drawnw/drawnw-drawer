// A view as it is -> the DocOps that make its file say so. Only what differs is changed, in place
// where possible, so drawnw-core (applyEdits) keeps the rest of the file as written: comments,
// cells it cannot read, the order of cells.
import type { DocOp } from "@/model/docop";
import { pointer } from "@/model/docop";
import { arr, isObject } from "@/model/draft";
import { jsonEqual } from "@/model/equal";
import type { Filter, Show, View, ViewFile } from "@/shared/view";
import { keyOfRef, refOfKey } from "./cells";
import { LAYOUT_VERSION, readFilter, readShow } from "./read";

/** The file a view not written yet starts from: its version alone. */
export function blankFile(version = LAYOUT_VERSION): ViewFile {
  return { text: `drawnwLayout: "${version}"\n`, value: { drawnwLayout: version } };
}

const FILTER_KEYS = ["roles", "areas", "devices", "clouds"] as const;
const SHOW_KEYS = ["include", "exclude", "segments", "links"] as const;

function filterValue(f: Filter): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const k of FILTER_KEYS) if (f[k] !== undefined) out[k] = f[k]!;
  return out;
}

function showValue(show: Show): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (show.include) out.include = filterValue(show.include);
  if (show.exclude) out.exclude = filterValue(show.exclude);
  if (show.segments) out.segments = show.segments;
  if (show.links) out.links = show.links;
  return out;
}

/** Ops making the file's `show` (`file`, as written) say `show`. */
function showOps(file: unknown, show: Show): DocOp[] {
  if (jsonEqual(readShow(file), show)) return [];
  const want = showValue(show);
  if (!isObject(file)) return Object.keys(want).length > 0 ? [{ op: "set", pointer: "/show", value: want }] : [];
  if (Object.keys(want).length === 0) return [{ op: "remove", pointer: "/show" }];
  const was = readShow(file);
  const ops: DocOp[] = [];
  for (const k of SHOW_KEYS) {
    if (jsonEqual(was[k], show[k])) continue;
    const at = pointer("show", k);
    if (show[k] === undefined) {
      if (k in file) ops.push({ op: "remove", pointer: at });
      continue;
    }
    const inner = file[k];
    if ((k === "include" || k === "exclude") && isObject(inner)) {
      // A filter changed: its lists, one by one.
      const before = readFilter(inner) ?? {};
      const after = show[k]!;
      for (const f of FILTER_KEYS) {
        if (jsonEqual(before[f], after[f])) continue;
        if (after[f] === undefined) ops.push({ op: "remove", pointer: pointer("show", k, f) });
        else ops.push({ op: "set", pointer: pointer("show", k, f), value: after[f] });
      }
      continue;
    }
    ops.push({ op: "set", pointer: at, value: want[k] });
  }
  return ops;
}

/**
 * Ops making the file's `layout` (`file`, as written) hold `cells`. A cell is matched with one of
 * the same element written in the file (in order) and changed there; one of an element no longer
 * among `cells` is replaced by one of an element new to them (an id changed), or else removed; the
 * rest are added at the end. Cells the drawer cannot read are left as they are.
 */
function cellOps(file: unknown, cells: View["cells"], facts: unknown): DocOp[] {
  const written = arr(file).map((c, index) => ({ index, key: keyOfRef(c), cell: c }));
  const readable = written.filter((w) => w.key !== undefined && isObject(w.cell));
  const used = new Set<number>();
  const matched: { at?: (typeof readable)[number]; want: View["cells"][number] }[] = cells.map((want) => {
    const at = readable.find((w) => w.key === want.key && !used.has(w.index));
    if (at) used.add(at.index);
    return { ...(at ? { at } : {}), want };
  });
  // Cells left in the file take the elements left without one: an id changed, in the same place.
  const left = readable.filter((w) => !used.has(w.index));
  for (const m of matched) {
    if (m.at) continue;
    const at = left.shift();
    if (at) m.at = at;
  }

  const ops: DocOp[] = [];
  const added: unknown[] = [];
  const gone = left.filter((w) => !matched.some((m) => m.at === w)).map((w) => w.index);
  for (const { at, want } of matched) {
    const ref = refOfKey(want.key, facts);
    if (!ref) {
      // An element that cannot be named in a file any more (a "?" / "×" no link has).
      if (at) gone.push(at.index);
      continue;
    }
    const value = { ...ref, row: want.cell.row, column: want.cell.column };
    if (!at) {
      added.push(value);
      continue;
    }
    const cell = at.cell as Record<string, unknown>;
    if (at.key !== want.key) ops.push({ op: "set", pointer: pointer("layout", at.index), value });
    else
      for (const k of ["row", "column"] as const) if (cell[k] !== want.cell[k]) ops.push({ op: "set", pointer: pointer("layout", at.index, k), value: want.cell[k] });
  }
  // Cells no element takes any more, from the last (indices stay right).
  for (const i of gone.sort((a, b) => b - a)) ops.push({ op: "remove", pointer: pointer("layout", i) });
  if (added.length > 0) {
    if (Array.isArray(file)) for (const c of added) ops.push({ op: "insert", pointer: "/layout/-", value: c });
    else ops.push({ op: "set", pointer: "/layout", value: added });
  }
  return ops;
}

/**
 * The DocOps that make the view's file (`view.file`, else a blank one) say what `view` says.
 * `facts`: the drawnw file's value, to name a "?" / "×" by the other end of its link.
 */
export function viewOps(view: View, facts: unknown): DocOp[] {
  const file = (view.file ?? blankFile(view.drawnwLayout)).value;
  const f = isObject(file) ? file : {};
  const ops: DocOp[] = [];
  for (const k of ["source", "kind", "title"] as const) if (f[k] !== view[k]) ops.push({ op: "set", pointer: pointer(k), value: view[k] });
  ops.push(...showOps(f.show, view.show));
  ops.push(...cellOps(f.layout, view.cells, facts));
  return ops;
}
