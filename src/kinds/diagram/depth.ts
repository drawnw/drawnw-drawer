// How far each node is from the outside world: the nearer end of a link goes up.
// Moved from layout/orient.ts.
import type { Graph, GraphNode } from "@/shared/drawing";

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
