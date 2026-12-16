// Which end of a link goes above the other. ELK puts the source of an edge above its
// target, so edges are given to it pointing away from the outside world: clouds first, then the
// devices linked to them, and so on. The order the endpoints are written in does not matter.
import type { Graph, GraphNode } from "@/diagram/graph";

/** Roles from the outside in, to start from when a group of linked nodes reaches no cloud. */
const ROLE_RANK = [
  "router",
  "firewall",
  "loadbalancer",
  "l3switch",
  "wireless-controller",
  "l2switch",
  "server",
  "ap",
  "client",
];

function roleRank(n: GraphNode): number {
  const r = n.kind === "device" && n.role !== undefined ? ROLE_RANK.indexOf(n.role) : -1;
  return r >= 0 ? r : ROLE_RANK.length;
}

/**
 * Hops from the nearest cloud, along links. A group of linked nodes without a cloud is measured
 * from its most outward device by role (the first written among equals). Unlinked nodes are 0.
 */
export function distances(graph: Graph): Map<string, number> {
  const next = new Map<string, string[]>();
  for (const e of graph.edges) {
    next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
    next.set(e.target, [...(next.get(e.target) ?? []), e.source]);
  }
  const dist = new Map<string, number>();
  const walk = (roots: string[]) => {
    const queue = [...roots];
    for (const r of roots) dist.set(r, 0);
    while (queue.length > 0) {
      const k = queue.shift()!;
      for (const m of next.get(k) ?? []) {
        if (dist.has(m)) continue;
        dist.set(m, dist.get(k)! + 1);
        queue.push(m);
      }
    }
  };
  walk(graph.nodes.filter((n) => n.kind === "cloud").map((n) => n.key));
  // Stable sort: the first written wins among nodes of the same rank.
  for (const n of [...graph.nodes].sort((a, b) => roleRank(a) - roleRank(b))) {
    if (!dist.has(n.key)) walk([n.key]);
  }
  return dist;
}

/**
 * Orders the two ends of an edge for ELK, upper end first: by layer hints when both have one
 * (ELK cannot point an edge from a later partition to an earlier one), else by distance; as
 * written on a tie.
 */
export function downward(
  a: string,
  b: string,
  dist: ReadonlyMap<string, number>,
  layer: (key: string) => number | undefined,
): [string, string] {
  const la = layer(a);
  const lb = layer(b);
  if (la !== undefined && lb !== undefined && la !== lb) return la < lb ? [a, b] : [b, a];
  return (dist.get(b) ?? 0) < (dist.get(a) ?? 0) ? [b, a] : [a, b];
}
