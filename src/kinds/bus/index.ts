// Kind "bus" (spec layout/spec.md §4 bus): one frame, the top, holding the segments (as buses) and
// the devices. Areas are not frames: a device only names its area. A bus is stretched across the
// devices joined to it.
import type { Board, BoardItem } from "@/shared/board";
import type { Graph } from "@/shared/drawing";
import { distances } from "@/kinds/diagram/depth";
import { UNASSIGNED } from "@/kinds/diagram/graph";
import type { Kind } from "../types";
import { toBusGraph } from "./graph";

function board(graph: Graph): Board {
  const joined = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = joined.get(e.target) ?? [];
    if (!list.includes(e.source)) joined.set(e.target, [...list, e.source]);
  }
  // The spec's element order (§4 bus): segments, then devices.
  const items: BoardItem[] = [];
  for (const n of graph.nodes) {
    if (n.kind === "segment") items.push({ key: n.key, kind: "segment", ...(n.id !== undefined ? { id: n.id } : {}), frame: null, span: joined.get(n.key) ?? [] });
  }
  for (const n of graph.nodes) {
    if (n.kind !== "device") continue;
    const item: BoardItem = { key: n.key, kind: "device", frame: null };
    if (n.id !== undefined) item.id = n.id;
    if (n.role !== undefined) item.role = n.role;
    if (n.parent !== UNASSIGNED) item.area = n.parent;
    items.push(item);
  }
  return {
    frames: [],
    items,
    links: graph.edges.map((e) => ({ key: e.key, ...(e.type !== undefined ? { type: e.type } : {}), source: e.source, target: e.target })),
    // Arranged automatically, from the outermost device by role: its buses below it, then the
    // devices on them, and so on.
    depth: Object.fromEntries(distances(graph)),
    picking: "bus",
    areas: graph.areas.map((a) => ({ key: a.key, ...(a.id !== undefined ? { id: a.id } : {}), parent: a.parent ?? null })),
  };
}

export const bus: Kind = {
  graph: (facts, _loose, addressing) => toBusGraph(facts, addressing.taps),
  board,
};
