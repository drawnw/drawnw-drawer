// Graph + hints → ELK input, and ELK output → positions.
import type { ElkExtendedEdge, ElkNode, LayoutOptions } from "elkjs/lib/elk-api";
import { type Graph, type GraphNode, UNASSIGNED } from "@/diagram/graph";
import type { LayoutHints } from "./hints";
import { distances, downward } from "./orient";

/**
 * Sizes and spaces are in rem (the root font size), so the diagram follows the text size the
 * browser is set to. Devices are measured with their port names (`Metrics.sizes`);
 * these are the sizes of the other nodes, and of a device not measured yet.
 */
export const NODE_REM: Record<GraphNode["kind"], { width: number; height: number }> = {
  device: { width: 6, height: 5.25 },
  cloud: { width: 7.5, height: 4 },
  unknown: { width: 2.5, height: 2.5 },
  missing: { width: 2.5, height: 2.5 },
};

/** What the layout needs from the page: the px of 1rem, and the measured size of each device. */
export interface Metrics {
  rem: number;
  sizes: Record<string, { width: number; height: number }>;
}

/** 1rem in browsers left at their default text size (and in tests). */
export const DEFAULT_METRICS: Metrics = { rem: 16, sizes: {} };

// Each site frame is laid out on its own (SEPARATE_CHILDREN): with INCLUDE_CHILDREN, ELK ignores
// both the model order and the partitions inside the frames. Edges are drawn by React Flow, so
// ELK only needs them to place nodes; links between frames are given to the root as links
// between the frames.
function layered(rem: number): LayoutOptions {
  return {
    "elk.algorithm": "layered",
    "elk.direction": "DOWN",
    "elk.separateConnectedComponents": "false",
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    "elk.layered.crossingMinimization.forceNodeModelOrder": "true",
    // Room for a line and the port names between two devices side by side, and between rows.
    "elk.spacing.nodeNode": String(4 * rem),
    "elk.layered.spacing.nodeNodeBetweenLayers": String(3.5 * rem),
  };
}

/**
 * Inside a frame whose devices have no order hints, ELK orders each layer to cut crossings; the
 * order they are written in only breaks ties (so devices without links stay as written).
 */
const FREE_ORDER: LayoutOptions = {
  "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  "elk.layered.crossingMinimization.forceNodeModelOrder": "false",
};

/**
 * Once a device is dragged, the frame's order is in the hints and must be kept.
 * Forcing the model order does not hold once there are links (ELK still swaps nodes to cut
 * crossings), so ELK is given the order as positions and told to keep them.
 */
const KEPT_ORDER: LayoutOptions = { "elk.layered.crossingMinimization.strategy": "INTERACTIVE" };

/** Positions that tell ELK (INTERACTIVE) the order of the nodes, and their layers. */
function atOrder(kids: ElkNode[], layerOf: Map<string, number>): ElkNode[] {
  // ELK compares centres: the step is far wider than any node or frame.
  return kids.map((k, i) => ({ ...k, x: i * 100_000, y: (layerOf.get(k.id) ?? 0) * 100_000 }));
}

function siteOptions(rem: number): LayoutOptions {
  return {
    ...layered(rem),
    // Room above for the site name and the port names of the top row.
    "elk.padding": `[top=${3.75 * rem},left=${1.5 * rem},bottom=${2 * rem},right=${1.5 * rem}]`,
    // An empty frame still needs room to be seen and to drop devices into.
    "elk.nodeSize.constraints": "[MINIMUM_SIZE]",
    "elk.nodeSize.minimum": `(${12.5 * rem}, ${8.75 * rem})`,
  };
}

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

function leaf(node: GraphNode, layer: number | undefined, metrics: Metrics): ElkNode {
  const r = NODE_REM[node.kind];
  return {
    id: node.key,
    ...(metrics.sizes[node.key] ?? { width: r.width * metrics.rem, height: r.height * metrics.rem }),
    layoutOptions: layer !== undefined ? { "elk.partitioning.partition": String(layer) } : undefined,
  };
}

/**
 * Layer hints by node. A "?" or a missing end has none of its own; it goes one layer below the
 * node at the other end when that one has a layer (otherwise it would be pulled to the top).
 */
export function layers(graph: Graph, hints: LayoutHints): Map<string, number> {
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

export function toElk(graph: Graph, hints: LayoutHints, metrics: Metrics = DEFAULT_METRICS): ElkNode {
  const siteOpts = siteOptions(metrics.rem);
  const rootOpts = layered(metrics.rem);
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
  const dist = distances(graph);
  /** A frame is as far out as its nearest node. */
  const containerDist = new Map<string, number>();
  for (const [key, c] of container) containerDist.set(c, Math.min(containerDist.get(c) ?? Infinity, dist.get(key) ?? 0));
  const frameEdges = new Map<string, ElkExtendedEdge[]>(graph.sites.map((s) => [s.key, []]));
  const rootEdges = new Map<string, ElkExtendedEdge>();
  for (const e of graph.edges) {
    const a = container.get(e.source)!;
    const b = container.get(e.target)!;
    // Layers are per frame (or among the nodes outside frames): compare them only within one.
    const together = a === b || (a === e.source && b === e.target);
    if (together && sameLayer(e.source, e.target)) continue;
    if (a === b && frameEdges.has(a)) {
      const [from, to] = downward(e.source, e.target, dist, (k) => layerOf.get(k));
      frameEdges.get(a)!.push({ id: e.key, sources: [from], targets: [to] });
    } else if (a !== b) {
      // Clouds (distance 0) go above the sites they connect, as is usual for network diagrams.
      const [from, to] = downward(a, b, containerDist, (k) => (clouds.has(k) ? layerOf.get(k) : undefined));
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
      const members = inFrame.get(s.key)!;
      const kids = ordered(members, hints).map((n) => leaf(n, layerOf.get(n.key), metrics));
      const hinted = members.some((n) => hints.nodes[n.key]?.order !== undefined);
      return {
        id: s.key,
        children: hinted ? atOrder(kids, layerOf) : kids,
        edges: frameEdges.get(s.key),
        layoutOptions: withPartitions(kids, { ...siteOpts, ...(hinted ? KEPT_ORDER : FREE_ORDER) }),
      };
    }),
    ...ordered(top, hints).map((n) => leaf(n, layerOf.get(n.key), metrics)),
  ];
  // The order of the site frames and of the clouds is kept as written or as dragged.
  return {
    id: "root",
    children: atOrder(children, layerOf),
    edges: [...rootEdges.values()],
    layoutOptions: withPartitions(children, { ...rootOpts, ...KEPT_ORDER }),
  };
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
