// Segment membership and colours.
import { arr, isObject, items, str } from "@/model/draft";
import type { Graph } from "@/shared/drawing";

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

/**
 * The 600 step of each hue of the Digital Agency dashboard palette, Light Blue first (the
 * segments need hues told apart). Red, close to the error colour, comes late.
 */
const COLORS = [
  "#008bf2", // LightBlue 600
  "#fb5b01", // Orange 600
  "#259d63", // Green 600
  "#d2a400", // Yellow 600
  "#3460fb", // Blue 600
  "#00a3bf", // Cyan 600
  "#fe3939", // Red 600
  "#666666", // SolidGray 600
];

export function segmentColor(index: number): string {
  return COLORS[index % COLORS.length]!;
}
