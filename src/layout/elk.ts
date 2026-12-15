// Graph + hints → ELK input, and ELK output → positions.
import type { ElkExtendedEdge, ElkNode, LayoutOptions } from "elkjs/lib/elk-api";
import { type Graph, type GraphNode, UNASSIGNED } from "@/diagram/graph";
import type { LayoutHints } from "./hints";

export const NODE_SIZE: Record<GraphNode["kind"], { width: number; height: number }> = {
  device: { width: 96, height: 72 },
  cloud: { width: 120, height: 64 },
  unknown: { width: 40, height: 40 },
  missing: { width: 40, height: 40 },
};

// Each site frame is laid out on its own (SEPARATE_CHILDREN): with INCLUDE_CHILDREN, ELK ignores
// both the model order and the partitions inside the frames. Edges are drawn by React Flow, so
// ELK only needs them to place nodes; links between frames are given to the root as links
// between the frames.
const LAYERED: LayoutOptions = {
  "elk.algorithm": "layered",
  "elk.direction": "DOWN",
  "elk.separateConnectedComponents": "false",
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
  // Room for a line and the port names between two devices side by side.
  "elk.spacing.nodeNode": "64",
  "elk.layered.spacing.nodeNodeBetweenLayers": "56",
};

const SITE_OPTIONS: LayoutOptions = {
  ...LAYERED,
  "elk.padding": "[top=60,left=24,bottom=32,right=24]",
  // An empty frame still needs room to be seen and to drop devices into.
  "elk.nodeSize.constraints": "[MINIMUM_SIZE]",
  "elk.nodeSize.minimum": "(200, 140)",
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Positions of sites and nodes. Children of a site are relative to it. */
export type Positions = Map<string, Box>;

function byHint(hints: LayoutHints, fallback: (key: string) => number) {
  return (a: string, b: string) => {
    const ha = hints.nodes[a]?.order;
    const hb = hints.nodes[b]?.order;
    if (ha !== undefined && hb !== undefined && ha !== hb) return ha - hb;
    if (ha !== undefined && hb === undefined) return -1;
    if (ha === undefined && hb !== undefined) return 1;
    return fallback(a) - fallback(b);
  };
}

function leaf(node: GraphNode, layer: number | undefined): ElkNode {
  return {
    id: node.key,
    ...NODE_SIZE[node.kind],
    layoutOptions: layer !== undefined ? { "elk.partitioning.partition": String(layer) } : undefined,
  };
}

/**
 * Layer hints by node. A "?" or a missing end has none of its own; it goes one layer below the
 * node at the other end when that one has a layer (otherwise it would be pulled to the top).
 */
function layers(graph: Graph, hints: LayoutHints): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of graph.nodes) {
    const layer = hints.nodes[n.key]?.layer;
    if ((n.kind === "device" || n.kind === "cloud") && layer !== undefined) out.set(n.key, layer);
  }
  for (const e of graph.edges) {
    for (const [end, other] of [[e.source, e.target], [e.target, e.source]] as const) {
      const n = graph.nodes.find((x) => x.key === end);
      const l = out.get(other);
      if ((n?.kind === "unknown" || n?.kind === "missing") && l !== undefined) out.set(end, l + 1);
    }
  }
  return out;
}

/** Orders a list of nodes: by hint, then as written in the YAML; "?" and missing ends last. */
function ordered(nodes: GraphNode[], hints: LayoutHints): GraphNode[] {
  const pos = new Map(nodes.map((n, i) => [n.key, i]));
  const rank = (n: GraphNode) => (n.kind === "device" || n.kind === "cloud" ? 0 : 1);
  const cmp = byHint(hints, (k) => pos.get(k)!);
  return [...nodes].sort((a, b) => rank(a) - rank(b) || cmp(a.key, b.key));
}

function withPartitions(children: ElkNode[], options: LayoutOptions): LayoutOptions {
  const partitioned = children.some((c) => c.layoutOptions?.["elk.partitioning.partition"] !== undefined);
  return partitioned ? { ...options, "elk.partitioning.activate": "true" } : options;
}

export function toElk(graph: Graph, hints: LayoutHints): ElkNode {
  const inFrame = new Map<string, GraphNode[]>(graph.sites.map((s) => [s.key, []]));
  const top: GraphNode[] = [];
  /** The root-level element each node is in: its frame, or itself. */
  const container = new Map<string, string>();
  for (const n of graph.nodes) {
    const parent = n.kind === "cloud" ? undefined : n.parent;
    const frame = parent !== undefined ? inFrame.get(parent) : undefined;
    if (frame) frame.push(n);
    else top.push(n);
    container.set(n.key, frame ? parent! : n.key);
  }

  const layerOf = layers(graph, hints);
  /**
   * Nodes put on the same layer (by dragging one beside the other) stay side by side even when a
   * link joins them: ELK always puts the ends of an edge on different layers, so such links are
   * not given to it. React Flow still draws them.
   */
  const sameLayer = (a: string, b: string) => layerOf.get(a) !== undefined && layerOf.get(a) === layerOf.get(b);

  const clouds = new Set(graph.nodes.filter((n) => n.kind === "cloud").map((n) => n.key));
  const frameEdges = new Map<string, ElkExtendedEdge[]>(graph.sites.map((s) => [s.key, []]));
  const rootEdges = new Map<string, ElkExtendedEdge>();
  for (const e of graph.edges) {
    const a = container.get(e.source)!;
    const b = container.get(e.target)!;
    // Layers are per frame (or among the nodes outside frames): compare them only within one.
    const together = a === b || (a === e.source && b === e.target);
    if (together && sameLayer(e.source, e.target)) continue;
    if (a === b && frameEdges.has(a)) frameEdges.get(a)!.push({ id: e.key, sources: [e.source], targets: [e.target] });
    else if (a !== b) {
      // Clouds go above the sites they connect, as is usual for network diagrams.
      const [from, to] = clouds.has(b) && !clouds.has(a) ? [b, a] : [a, b];
      if (!rootEdges.has(`${from}>${to}`)) rootEdges.set(`${from}>${to}`, { id: `${from}>${to}`, sources: [from], targets: [to] });
    }
  }

  const siteOrder = (key: string) => {
    if (key === UNASSIGNED) return Number.MAX_SAFE_INTEGER;
    const s = graph.sites.find((x) => x.key === key)!;
    const hinted = s.id !== undefined ? hints.sites.indexOf(s.id) : -1;
    return hinted >= 0 ? hinted - graph.sites.length : s.index;
  };
  const sites = [...graph.sites].sort((a, b) => siteOrder(a.key) - siteOrder(b.key));

  const children: ElkNode[] = [
    ...sites.map((s) => {
      const kids = ordered(inFrame.get(s.key)!, hints).map((n) => leaf(n, layerOf.get(n.key)));
      return { id: s.key, children: kids, edges: frameEdges.get(s.key), layoutOptions: withPartitions(kids, SITE_OPTIONS) };
    }),
    ...ordered(top, hints).map((n) => leaf(n, layerOf.get(n.key))),
  ];
  return { id: "root", children, edges: [...rootEdges.values()], layoutOptions: withPartitions(children, LAYERED) };
}

export function positionsOf(result: ElkNode): Positions {
  const out: Positions = new Map();
  const walk = (n: ElkNode) => {
    for (const c of n.children ?? []) {
      out.set(c.id, { x: c.x ?? 0, y: c.y ?? 0, width: c.width ?? 0, height: c.height ?? 0 });
      walk(c);
    }
  };
  walk(result);
  return out;
}
