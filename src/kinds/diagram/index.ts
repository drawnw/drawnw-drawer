// Kind "diagram" (spec layout/spec.md §4): areas are frames, nested by `parent`; devices are in
// their area, clouds at the top, a "?" / "×" next to the device at the other end of its link.
import type { Board, BoardItem } from "@/shared/board";
import type { Graph } from "@/shared/drawing";
import type { Membership } from "@/shared/taps";
import type { Kind } from "../types";
import { distances } from "./depth";
import { containerOf, toGraph, UNASSIGNED } from "./graph";

function board(graph: Graph): Board {
  const frame = (key: string) => containerOf(graph, key) ?? null;
  // The device at the other end of each "?" / "×" / missing end.
  const anchor = new Map<string, string>();
  const devices = new Set(graph.nodes.filter((n) => n.kind === "device").map((n) => n.key));
  for (const e of graph.edges) {
    if (devices.has(e.source)) anchor.set(e.target, e.source);
    if (devices.has(e.target)) anchor.set(e.source, e.target);
  }
  // The spec's element order: areas as written (the unassigned frame last), devices, clouds,
  // then the "?" / "×" in the order of the links, and the loose ones.
  const areas: BoardItem[] = [...graph.areas]
    .sort((a, b) => (a.key === UNASSIGNED ? 1 : 0) - (b.key === UNASSIGNED ? 1 : 0) || a.index - b.index)
    .map((a) => ({ key: a.key, kind: "area", ...(a.id !== undefined ? { id: a.id } : {}), frame: frame(a.key) }));
  const nodes: BoardItem[] = graph.nodes.map((n) => {
    const item: BoardItem = { key: n.key, kind: n.kind, frame: frame(n.key) };
    if ((n.kind === "device" || n.kind === "cloud") && n.id !== undefined) item.id = n.id;
    if (n.kind === "device" && n.role !== undefined) item.role = n.role;
    if (anchor.has(n.key) && n.kind !== "device" && n.kind !== "cloud") item.anchor = anchor.get(n.key)!;
    if ((n.kind === "unknown" || n.kind === "none") && n.link < 0) item.loose = true;
    return item;
  });
  return {
    frames: graph.areas.map((a) => ({ key: a.key, parent: a.parent ?? null })),
    items: [...areas, ...nodes],
    links: graph.edges.map((e) => ({ key: e.key, ...(e.type !== undefined ? { type: e.type } : {}), source: e.source, target: e.target })),
    depth: Object.fromEntries(distances(graph)),
  };
}

/** The graph with each device's segments: those its interfaces belong to (spec drawnw §7, for S-5). */
function withSegments(graph: Graph, memberships: readonly Membership[]): Graph {
  const of = new Map<number, string[]>();
  for (const m of memberships) {
    const device = /^\/devices\/(\d+)\//.exec(m.interface);
    if (!device || m.segment === undefined) continue;
    const list = of.get(Number(device[1])) ?? [];
    if (!list.includes(m.segment)) of.set(Number(device[1]), [...list, m.segment]);
  }
  return { ...graph, nodes: graph.nodes.map((n) => (n.kind === "device" && of.has(n.index) ? { ...n, segments: of.get(n.index)! } : n)) };
}

export const diagram: Kind = {
  graph: (facts, loose, addressing) => withSegments(toGraph(facts, loose.keys, loose.areas), addressing.memberships),
  board,
};
