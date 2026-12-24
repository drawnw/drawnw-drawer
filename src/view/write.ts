// The drawer's view -> the text of a drawnw-layout file, laid out as in the spec's examples:
// items in the reference's order, filters and cells written inline.
import { Document, isMap, isScalar, isSeq, type Pair, YAMLMap } from "yaml";
import type { Filter, Show, View } from "@/shared/view";
import { refOfKey } from "./cells";
import { LAYOUT_VERSION } from "./read";

function filterValue(f: Filter): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const k of ["roles", "areas", "devices", "clouds"] as const) if (f[k] !== undefined) out[k] = f[k]!;
  return out;
}

function showValue(show: Show): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  if (show.include) out.include = filterValue(show.include);
  if (show.exclude) out.exclude = filterValue(show.exclude);
  if (show.segments) out.segments = show.segments;
  if (show.links) out.links = show.links;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The file's text, at the version the drawer writes. Cells are written in the view's order; those that cannot be named in a file
 * (spec cell: no id, or a "?" / "×" no link has any more) are left out. `facts` is the drawnw
 * file's value, to name a "?" / "×" by the other end of its link.
 */
export function writeView(view: View, facts: unknown): string {
  const layout = view.cells.flatMap(({ key, cell }) => {
    const ref = refOfKey(key, facts);
    return ref ? [{ ...ref, row: cell.row, column: cell.column }] : [];
  });
  const show = showValue(view.show);
  const value = {
    // The version the drawer writes, whatever the file read had: it writes what that version can say.
    drawnwLayout: LAYOUT_VERSION,
    source: view.source,
    kind: view.kind,
    title: view.title,
    ...(show ? { show } : {}),
    ...(layout.length > 0 ? { layout } : {}),
  };
  const doc = new Document(value, { version: "1.2" });
  const top = doc.contents as YAMLMap;
  for (const pair of top.items as Pair[]) {
    const key = isScalar(pair.key) ? pair.key.value : undefined;
    if (key === "drawnwLayout" && isScalar(pair.value)) pair.value.type = "QUOTE_DOUBLE";
    if (key === "show" && isMap(pair.value)) {
      // `include: { areas: [hq] }`, `segments: [a, b]`
      for (const p of pair.value.items as Pair[]) if (isMap(p.value) || isSeq(p.value)) p.value.flow = true;
    }
    if (key === "layout" && isSeq(pair.value)) {
      pair.key = doc.createNode("layout");
      (pair.key as { spaceBefore?: boolean }).spaceBefore = true;
      for (const c of pair.value.items) if (isMap(c)) c.flow = true;
    }
  }
  return doc.toString({ lineWidth: 0, flowCollectionPadding: true });
}
