// Graph + hints → ELK input, and ELK output → positions.
import type { ElkExtendedEdge, ElkNode, LayoutOptions } from "elkjs/lib/elk-api";
import { containerOf, framesOf, type Graph, type GraphNode, isPlaceholder, UNASSIGNED } from "@/diagram/graph";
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
  none: { width: 2.5, height: 2.5 },
  missing: { width: 2.5, height: 2.5 },
};

/** What the layout needs from the page: the px of 1rem, and the measured size of each device. */
export interface Metrics {
  rem: number;
  sizes: Record<string, { width: number; height: number }>;
}

/** 1rem in browsers left at their default text size (and in tests). */
export const DEFAULT_METRICS: Metrics = { rem: 16, sizes: {} };

// Each area frame is laid out on its own (SEPARATE_CHILDREN): with INCLUDE_CHILDREN, ELK ignores
// both the model order and the partitions inside the frames. Edges are drawn by React Flow, so
// ELK only needs them to place nodes; a link between two frames is given to the innermost frame
// (or the root) holding both, as a link between what holds each end there.
/** The space between two rows of lines' horizontal parts (edges.tsx spreads them this far apart). */
export const LANE_REM = 0.75;

/**
 * Space between layers for a container where at most `lines` lines leave one node (or frame):
 * their horizontal parts run between the layers, one lane each.
 */
function betweenLayers(rem: number, lines: number): LayoutOptions {
  return { "elk.layered.spacing.nodeNodeBetweenLayers": String(Math.max(3.5, (Math.min(lines, 16) + 1) * LANE_REM) * rem) };
}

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

function areaOptions(rem: number): LayoutOptions {
  return {
    ...layered(rem),
    // Room above for the area name and the port names of the top row.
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

/** Positions of area frames and nodes. Children of a frame are relative to it. */
export type Positions = Map<string, Box>;

/** The box of a frame or node in absolute coordinates (adding up the frames it is in). */
export function absoluteBox(graph: Graph, positions: Positions, key: string): Box | undefined {
  const box = positions.get(key);
  if (!box) return undefined;
  let { x, y } = box;
  for (const f of framesOf(graph, key)) {
    const p = positions.get(f);
    if (p) {
      x += p.x;
      y += p.y;
    }
  }
  return { ...box, x, y };
}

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
 * Layer hints by node. A "?", "×" or missing end has none of its own; it goes one layer below the
 * node at the other end when that one has a layer (otherwise it would be pulled to the top).
 */
/** Nodes placed by hints: devices, clouds and the loose "?" / "×" (lined up like devices). */
const placedByHints = (n: GraphNode) => n.kind === "device" || n.kind === "cloud" || (isPlaceholder(n) && n.link < 0);

export function layers(graph: Graph, hints: LayoutHints): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of graph.nodes) {
    const layer = hints.nodes[n.key]?.layer;
    if (placedByHints(n) && layer !== undefined) out.set(n.key, layer);
  }
  // Area frames have rows like devices.
  for (const a of graph.areas) {
    const layer = hints.nodes[a.key]?.layer;
    if (layer !== undefined) out.set(a.key, layer);
  }
  for (const e of graph.edges) {
    for (const [end, other] of [[e.source, e.target], [e.target, e.source]] as const) {
      const n = graph.nodes.find((x) => x.key === end);
      const l = out.get(other);
      if ((n?.kind === "unknown" || n?.kind === "none" || n?.kind === "missing") && l !== undefined) out.set(end, l + 1);
    }
  }
  return out;
}

/** Orders a list of nodes: by hint, then as written in the YAML; linked "?", "×" and missing ends last. */
function ordered(nodes: GraphNode[], hints: LayoutHints): GraphNode[] {
  const pos = new Map(nodes.map((n, i) => [n.key, i]));
  const rank = (n: GraphNode) => (placedByHints(n) ? 0 : 1);
  const cmp = byHint(hints, (k) => pos.get(k)!);
  return [...nodes].sort((a, b) => rank(a) - rank(b) || cmp(a.key, b.key));
}

function withPartitions(children: ElkNode[], options: LayoutOptions): LayoutOptions {
  const partitioned = children.some((c) => c.layoutOptions?.["elk.partitioning.partition"] !== undefined);
  return partitioned ? { ...options, "elk.partitioning.activate": "true" } : options;
}

const ROOT = "root";

export function toElk(graph: Graph, hints: LayoutHints, metrics: Metrics = DEFAULT_METRICS): ElkNode {
  const areaOpts = areaOptions(metrics.rem);
  /** What each container (an area frame, or the root) holds directly. */
  const nodesIn = new Map<string, GraphNode[]>([[ROOT, []]]);
  const framesIn = new Map<string, string[]>([[ROOT, []]]);
  for (const a of graph.areas) {
    nodesIn.set(a.key, []);
    framesIn.set(a.key, []);
  }
  const containerKey = (key: string) => containerOf(graph, key) ?? ROOT;
  for (const a of graph.areas) framesIn.get(containerKey(a.key))!.push(a.key);
  for (const n of graph.nodes) nodesIn.get(containerKey(n.key))!.push(n);

  /** The containers `key` is in, outermost (the root) first, ending with `key` itself. */
  const chain = (key: string) => [ROOT, ...framesOf(graph, key).reverse(), key];

  const layerOf = layers(graph, hints);
  /**
   * Nodes put on the same layer (by dragging one beside the other) stay side by side even when a
   * link joins them: ELK always puts the ends of an edge on different layers, so such links are
   * not given to it. React Flow still draws them.
   */
  const sameLayer = (a: string, b: string) => layerOf.get(a) !== undefined && layerOf.get(a) === layerOf.get(b);

  const dist = distances(graph);
  /** A frame is as far out as its nearest node. */
  const reach = new Map<string, number>(dist);
  for (const n of graph.nodes) {
    for (const f of framesOf(graph, n.key)) reach.set(f, Math.min(reach.get(f) ?? Infinity, dist.get(n.key) ?? 0));
  }
  const edgesIn = new Map<string, Map<string, ElkExtendedEdge>>([...nodesIn.keys()].map((k) => [k, new Map()]));
  /** In each container, how many lines leave each of its nodes and frames (for the space between layers). */
  const lines = new Map<string, Map<string, number>>();
  const count = (where: string, key: string) => {
    const m = lines.get(where) ?? new Map<string, number>();
    m.set(key, (m.get(key) ?? 0) + 1);
    lines.set(where, m);
  };
  const mostLines = (where: string) => Math.max(0, ...(lines.get(where)?.values() ?? []));
  for (const e of graph.edges) {
    const ca = chain(e.source);
    const cb = chain(e.target);
    let i = 0;
    while (i < ca.length && i < cb.length && ca[i] === cb[i]) i++;
    if (i >= ca.length || i >= cb.length) continue; // an end inside the other: not a layout edge
    const where = ca[i - 1]!;
    const a = ca[i]!;
    const b = cb[i]!;
    const nodesThere = a === e.source && b === e.target;
    // Layers are per container: compare them only between nodes in the same one.
    // Two nodes (or frames) put on the same row stay side by side: the line is not given to ELK.
    if (sameLayer(a, b)) continue;
    count(where, a);
    count(where, b);
    const [from, to] = nodesThere
      ? downward(e.source, e.target, dist, (k) => layerOf.get(k))
      : // Clouds (distance 0) go above the frames they connect, as is usual for network diagrams;
        // frames (and clouds) put on rows by a drag follow their rows.
        downward(a, b, reach, (k) => layerOf.get(k));
    const id = nodesThere ? e.key : `${from}>${to}`;
    const list = edgesIn.get(where)!;
    if (!list.has(id) && !list.has(`${to}>${from}`)) list.set(id, { id, sources: [from], targets: [to] });
  }

  /** Frames among siblings: as dragged (`hints.areas`), else as written; the unassigned frame last. */
  const frameOrder = (key: string) => {
    if (key === UNASSIGNED) return Number.MAX_SAFE_INTEGER;
    const a = graph.areas.find((x) => x.key === key)!;
    const hinted = a.id !== undefined ? hints.areas.indexOf(a.id) : -1;
    return hinted >= 0 ? hinted - graph.areas.length : a.index;
  };

  const build = (key: string): ElkNode[] => {
    const frames = [...framesIn.get(key)!].sort((a, b) => frameOrder(a) - frameOrder(b));
    const nodes = ordered(nodesIn.get(key)!, hints);
    const frameKids: ElkNode[] = frames.map((f) => {
      const kids = build(f);
      const own = nodesIn.get(f)!;
      // Kept as dragged once a node or a frame in it has been moved; otherwise ELK cuts crossings.
      const hinted = own.some((n) => hints.nodes[n.key]?.order !== undefined) || framesIn.get(f)!.some((c) => hasAreaHint(c));
      const layer = layerOf.get(f);
      return {
        id: f,
        children: hinted ? atOrder(kids, layerOf) : kids,
        edges: [...edgesIn.get(f)!.values()],
        layoutOptions: {
          ...withPartitions(kids, { ...areaOpts, ...(hinted ? KEPT_ORDER : FREE_ORDER), ...betweenLayers(metrics.rem, mostLines(f)) }),
          // The frame's own row among its siblings.
          ...(layer !== undefined ? { "elk.partitioning.partition": String(layer) } : {}),
        },
      };
    });
    const leaves = nodes.map((n) => leaf(n, layerOf.get(n.key), metrics));
    // At the top, frames come before the clouds and the rest (as before nesting); inside a frame,
    // its devices before the frames in it. Once dragged, devices and frames are in their hints' order.
    const kids = key === ROOT ? [...frameKids, ...leaves] : [...leaves, ...frameKids];
    if (!kids.some((k) => hints.nodes[k.id]?.order !== undefined)) return kids;
    const pos = new Map(kids.map((k, i) => [k.id, i]));
    const cmp = byHint(hints, (k) => pos.get(k)!);
    return [...kids].sort((x, y) => cmp(x.id, y.id));
  };
  const hasAreaHint = (key: string) => {
    const a = graph.areas.find((x) => x.key === key);
    return hints.nodes[key]?.order !== undefined || (a?.id !== undefined && hints.areas.includes(a.id));
  };

  const children = build(ROOT);
  // The order of the top frames and of the clouds is kept as written or as dragged.
  return {
    id: ROOT,
    children: atOrder(children, layerOf),
    edges: [...edgesIn.get(ROOT)!.values()],
    layoutOptions: withPartitions(children, { ...layered(metrics.rem), ...KEPT_ORDER, ...betweenLayers(metrics.rem, mostLines(ROOT)) }),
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
