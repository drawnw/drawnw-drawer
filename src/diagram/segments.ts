// Segment membership and colours.
import { isObject, items, str } from "@/model/draft";
import type { Graph } from "@/shared/drawing";

/** Device node keys whose interfaces belong to the segment (from their addresses, drawnw-core). */
export function segmentMembers(graph: Graph, segmentId: string): string[] {
  return graph.nodes.flatMap((n) => (n.kind === "device" && n.segments?.includes(segmentId) ? [n.key] : []));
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
