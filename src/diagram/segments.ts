// Segment membership and colours.
import { arr, isObject, items, str } from "@/model/draft";
import type { Graph } from "./graph";

/** Device node keys whose interfaces belong to the segment. */
export function segmentMembers(doc: unknown, graph: Graph, segmentId: string): string[] {
  const keys: string[] = [];
  for (const n of graph.nodes) {
    if (n.kind !== "device") continue;
    const d = items(doc, "devices")[n.index];
    const inSegment = isObject(d) && arr(d.interfaces).some((f) => isObject(f) && arr(f.segments).includes(segmentId));
    if (inSegment) keys.push(n.key);
  }
  return keys;
}

export function segmentIds(doc: unknown): { index: number; id?: string; label: string }[] {
  return items(doc, "segments").map((s, index) => {
    const id = isObject(s) ? str(s.id) : undefined;
    const name = isObject(s) ? str(s.name) : undefined;
    return { index, id, label: name ? `${name} (${id ?? "?"})` : (id ?? `(segments[${index}])`) };
  });
}

const HUES = [250, 150, 30, 310, 90, 200, 0, 60];

export function segmentColor(index: number): string {
  return `oklch(0.7 0.14 ${HUES[index % HUES.length]})`;
}
