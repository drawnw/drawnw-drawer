// What a drag means. Nodes cannot be put anywhere: a drop changes the order,
// the layer or the area, and the layout is computed again.
//
// When a node is dropped in a frame, the rows (layers) and order of every node in that frame are
// written as hints, as they are seen now. Otherwise ELK would put the nodes without a layer hint
// on the top layer as soon as one node has one.
import { containerOf, framesOf, type Graph, type GraphNode, isPlaceholder, UNASSIGNED } from "@/diagram/graph";
import type { DocOp } from "@/model/docop";
import { setField } from "@/model/ops";
import { absoluteBox, type Box, type Positions } from "./elk";
import type { LayoutHints } from "./hints";

export interface Point {
  x: number;
  y: number;
}

export interface DropResult {
  hints: LayoutHints;
  ops: DocOp[];
  /**
   * For a loose "?" / "×" (not saved): the area it is now in (undefined at the top), when it
   * changes. Like a device, it goes in the frame it is dropped in.
   */
  loose?: { key: string; area: string | undefined };
  /**
   * Where the node will go, for the drop indicator: a vertical bar between the nodes on a row, or a
   * horizontal one between rows for a new row (absolute, the bar's own box).
   */
  marker: { frame: string | null } & Box;
}

/** A "?" / "×" placed from the parts list and not connected yet. */
const isLoose = (n: GraphNode) => isPlaceholder(n) && n.link < 0;

const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Thickness of the drop indicator. */
export const BAR = 4;
/** Gap between the indicator and the nodes beside it. */
const GAP = 12;

const vertical = (x: number, y: number, height: number): Box => ({ x: x - BAR / 2, y, width: BAR, height });

/** Groups boxes into rows by their centre y, top to bottom, each row left to right. */
function rows(boxes: { key: string; box: Box }[]): { key: string; box: Box }[][] {
  const sorted = [...boxes].sort((a, b) => centre(a.box).y - centre(b.box).y);
  const out: { key: string; box: Box }[][] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    // On the same row when its centre is level with the first of the row (devices differ in height).
    const first = last?.[0]!.box;
    if (last && first && centre(b.box).y > first.y && centre(b.box).y < first.y + first.height) last.push(b);
    else out.push([b]);
  }
  for (const r of out) r.sort((a, b) => centre(a.box).x - centre(b.box).x);
  return out;
}

/** Puts `key` into the rows at `point` and returns the new layer / order of every node. */
function arrange(members: { key: string; box: Box }[], key: string, size: Box, point: Point) {
  const rs = rows(members);
  let row = rs.findIndex((r) => Math.abs(centre(r[0]!.box).y - point.y) <= size.height / 2);
  let between: Box | undefined;
  if (row < 0) {
    // A new row, between the rows above and below the point.
    row = rs.filter((r) => centre(r[0]!.box).y < point.y).length;
    between = newRow(rs[row - 1], rs[row], members, size, point);
    rs.splice(row, 0, []);
  }
  const target = rs[row]!;
  const index = target.filter((m) => centre(m.box).x < point.x).length;
  const moved = { key, box: { ...size, x: point.x - size.width / 2, y: point.y - size.height / 2 } };
  target.splice(index, 0, moved);

  const nodes: LayoutHints["nodes"] = {};
  let order = 0;
  rs.forEach((r, layer) => {
    for (const m of r) nodes[m.key] = { order: order++, layer };
  });
  if (between) return { nodes, marker: between };
  // Marker: a vertical bar between the neighbours on the target row.
  const left = target[index - 1]?.box;
  const right = target[index + 1]?.box;
  const x = left && right ? (left.x + left.width + right.x) / 2 : left ? left.x + left.width + GAP : right ? right.x - GAP : point.x;
  const y = (left ?? right)?.y ?? point.y - size.height / 2;
  return { nodes, marker: vertical(x, y, size.height) };
}

/**
 * A horizontal bar between the rows `above` and `below` (either may be missing), as wide as the
 * nodes of the frame and the dropped node.
 */
function newRow(
  above: { box: Box }[] | undefined,
  below: { box: Box }[] | undefined,
  members: { box: Box }[],
  size: Box,
  point: Point,
): Box {
  const bottom = above && Math.max(...above.map((m) => m.box.y + m.box.height));
  const top = below && Math.min(...below.map((m) => m.box.y));
  const y = bottom !== undefined && top !== undefined ? (bottom + top) / 2 : bottom !== undefined ? bottom + GAP : top !== undefined ? top - GAP : point.y;
  const boxes = [...members.map((m) => m.box), { ...size, x: point.x - size.width / 2 }];
  const x = Math.min(...boxes.map((b) => b.x));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  return { x, y: y - BAR / 2, width: right - x, height: BAR };
}

/** The innermost frame at `point` (absolute), or null outside every frame. */
export function frameAt(graph: Graph, positions: Positions, point: Point): string | null {
  // Frames are listed parents first, so the last one containing the point is the innermost.
  let found: string | null = null;
  for (const a of graph.areas) {
    const b = absoluteBox(graph, positions, a.key);
    if (b && point.x >= b.x && point.x <= b.x + b.width && point.y >= b.y && point.y <= b.y + b.height) found = a.key;
  }
  return found;
}

/**
 * The frame a new part (or a loose "?" / "×") dropped at `point` goes into: the innermost frame at
 * the point; else the nearest frame no further than `near` (frames fit their content closely, so
 * a drop just below the last row is just outside), the innermost on a tie; else null.
 */
export function frameNear(graph: Graph, positions: Positions, point: Point, near: number): string | null {
  const at = frameAt(graph, positions, point);
  if (at !== null || near <= 0) return at;
  let found: string | null = null;
  let best = Infinity;
  for (const a of graph.areas) {
    const b = absoluteBox(graph, positions, a.key);
    if (!b) continue;
    const dx = Math.max(b.x - point.x, 0, point.x - (b.x + b.width));
    const dy = Math.max(b.y - point.y, 0, point.y - (b.y + b.height));
    const d = Math.hypot(dx, dy);
    // Frames are listed parents first: on a tie, the later (inner) one wins.
    if (d <= near && d <= best) {
      found = a.key;
      best = d;
    }
  }
  return found;
}

/**
 * The result of dropping `key` with its centre at `point` (absolute coordinates), or null when
 * the node cannot be moved (e.g. a "?"). An area frame is placed by its left edge at `point`, and
 * goes into the frame under `pointer` (where the mouse is).
 */
export function dropNode(
  doc: unknown,
  graph: Graph,
  positions: Positions,
  hints: LayoutHints,
  key: string,
  point: Point,
  pointer: Point = point,
  near = 0,
): DropResult | null {
  if (graph.areas.some((a) => a.key === key)) return dropArea(doc, graph, positions, hints, key, point, pointer);
  const node = graph.nodes.find((n) => n.key === key);
  const box = positions.get(key);
  if (!node || !box) return null;

  if (isLoose(node)) {
    // In the frame at (or near) the point, among its devices; elsewhere at the top, among the clouds.
    const hit = frameNear(graph, positions, point, near);
    const frame = hit !== null && hit !== UNASSIGNED ? hit : undefined;
    const area = frame !== undefined ? graph.areas.find((a) => a.key === frame)?.id : undefined;
    if (frame !== undefined && area === undefined) return null;
    const members = graph.nodes
      .filter((n) => n.key !== key && (frame !== undefined ? n.kind === "device" || isLoose(n) : n.kind === "cloud" || isLoose(n)))
      .filter((n) => containerOf(graph, n.key) === frame)
      .flatMap((n) => {
        const b = absoluteBox(graph, positions, n.key);
        return b ? [{ key: n.key, box: b }] : [];
      });
    const { nodes, marker } = arrange(members, key, box, point);
    return {
      hints: { ...hints, nodes: { ...hints.nodes, ...nodes } },
      ops: [],
      ...(frame !== containerOf(graph, key) ? { loose: { key, area } } : {}),
      marker: { frame: frame ?? null, ...marker },
    };
  }

  if (node.kind === "device") {
    const frame = frameAt(graph, positions, point) ?? node.parent;
    const ops: DocOp[] = [];
    if (frame !== node.parent) {
      // Moving to another frame changes the device's area (to none for the unassigned frame).
      const target = graph.areas.find((a) => a.key === frame);
      if (frame === UNASSIGNED) ops.push(...setField(doc, ["devices", node.index, "area"], undefined));
      else if (target?.id !== undefined) ops.push(...setField(doc, ["devices", node.index, "area"], target.id));
      else return null;
    }
    const members = graph.nodes
      // The loose "?" / "×" in the frame are lined up with its devices.
      .filter((n) => (n.kind === "device" || isLoose(n)) && containerOf(graph, n.key) === frame && n.key !== key)
      .flatMap((n) => {
        const b = absoluteBox(graph, positions, n.key);
        return b ? [{ key: n.key, box: b }] : [];
      });
    const { nodes, marker } = arrange(members, key, box, point);
    return { hints: { ...hints, nodes: { ...hints.nodes, ...nodes } }, ops, marker: { frame, ...marker } };
  }

  if (node.kind === "cloud") {
    const members = graph.nodes
      .filter((n) => (n.kind === "cloud" || (isLoose(n) && containerOf(graph, n.key) === undefined)) && n.key !== key)
      .flatMap((n) => {
        const b = positions.get(n.key);
        return b ? [{ key: n.key, box: b }] : [];
      });
    const { nodes, marker } = arrange(members, key, box, point);
    return { hints: { ...hints, nodes: { ...hints.nodes, ...nodes } }, ops: [], marker: { frame: null, ...marker } };
  }
  return null;
}

/** The frame an area dropped at `pointer` goes into: not itself or one of its own frames. */
function areaTarget(graph: Graph, positions: Positions, key: string, pointer: Point): string | undefined {
  let found: string | undefined;
  for (const a of graph.areas) {
    // The unassigned frame and the frames inside the moved one cannot take it (A-1).
    if (a.key === UNASSIGNED || a.key === key || framesOf(graph, a.key).includes(key)) continue;
    const b = absoluteBox(graph, positions, a.key);
    if (b && pointer.x >= b.x && pointer.x <= b.x + b.width && pointer.y >= b.y && pointer.y <= b.y + b.height) found = a.key;
  }
  return found;
}

/**
 * A frame dropped in another frame moves into it (its `parent` changes; outside every frame it has
 * none). Among the frames it lands with, its place is by its left edge.
 */
function dropArea(
  doc: unknown,
  graph: Graph,
  positions: Positions,
  hints: LayoutHints,
  key: string,
  point: Point,
  pointer: Point,
): DropResult | null {
  const area = graph.areas.find((a) => a.key === key);
  const box = absoluteBox(graph, positions, key);
  if (!area || area.key === UNASSIGNED || area.id === undefined || !box) return null;
  const parent = areaTarget(graph, positions, key, pointer);
  const ops: DocOp[] = [];
  if (parent !== containerOf(graph, key)) {
    const target = graph.areas.find((a) => a.key === parent);
    if (parent !== undefined && target?.id === undefined) return null;
    ops.push(...setField(doc, ["areas", area.index, "parent"], target?.id));
  }
  const others = graph.areas
    .filter((a) => a.key !== UNASSIGNED && a.key !== key && a.id !== undefined && a.parent === parent && positions.has(a.key))
    .map((a) => ({ id: a.id!, box: absoluteBox(graph, positions, a.key)! }))
    .sort((a, b) => centre(a.box).x - centre(b.box).x);
  const index = others.filter((f) => centre(f.box).x < point.x).length;
  const order = [...others.slice(0, index).map((f) => f.id), area.id, ...others.slice(index).map((f) => f.id)];
  // Frames elsewhere keep their place in the hints.
  const areas = [...hints.areas.filter((id) => !order.includes(id)), ...order];
  const left = others[index - 1]?.box;
  const right = others[index]?.box;
  const x = left ? left.x + left.width + 20 : right ? right.x - 20 : point.x;
  const y = (left ?? right)?.y ?? box.y;
  return { hints: { ...hints, areas }, ops, marker: { frame: parent ?? null, ...vertical(x, y, (left ?? right ?? box).height) } };
}

/**
 * The result of dropping a new node (from the parts list) with its centre at `point`, as if it
 * were moved there: `node` is not in the graph yet, and is `size` big.
 */
export function dropNew(
  doc: unknown,
  graph: Graph,
  positions: Positions,
  hints: LayoutHints,
  node: GraphNode,
  size: { width: number; height: number },
  point: Point,
  near: number,
): DropResult | null {
  const box = { x: point.x - size.width / 2, y: point.y - size.height / 2, ...size };
  return dropNode(doc, { ...graph, nodes: [...graph.nodes, node] }, new Map(positions).set(node.key, box), hints, node.key, point, point, near);
}

/**
 * The hints that keep everything where it is now (only a drag moves things): in
 * each frame (and at the top), the rows and order of the devices, clouds and loose "?" / "×" as
 * they are seen, and the order of the frames among their siblings. Taken before a change that
 * would otherwise lay things out again, such as a new line.
 */
export function freezeHints(graph: Graph, positions: Positions, hints: LayoutHints): LayoutHints {
  const groups = new Map<string | undefined, { key: string; box: Box }[]>();
  for (const n of graph.nodes) {
    if (n.kind !== "device" && n.kind !== "cloud" && !isLoose(n)) continue;
    const box = absoluteBox(graph, positions, n.key);
    if (!box) continue;
    const c = containerOf(graph, n.key);
    groups.set(c, [...(groups.get(c) ?? []), { key: n.key, box }]);
  }
  const nodes: LayoutHints["nodes"] = { ...hints.nodes };
  for (const members of groups.values()) {
    let order = 0;
    rows(members).forEach((r, layer) => {
      for (const m of r) nodes[m.key] = { order: order++, layer };
    });
  }
  // Frames among their siblings, left to right.
  const siblings = new Map<string | undefined, { id: string; x: number }[]>();
  for (const a of graph.areas) {
    const box = absoluteBox(graph, positions, a.key);
    if (a.key === UNASSIGNED || a.id === undefined || !box) continue;
    siblings.set(a.parent, [...(siblings.get(a.parent) ?? []), { id: a.id, x: box.x }]);
  }
  const ordered = [...siblings.values()].flatMap((list) => list.sort((p, q) => p.x - q.x).map((f) => f.id));
  return { areas: [...hints.areas.filter((id) => !ordered.includes(id)), ...ordered], nodes };
}
