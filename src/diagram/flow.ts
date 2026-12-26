// A scene (what a view draws, and where) → React Flow nodes and edges.
import type { Edge, Node } from "@xyflow/react";
import { type Side, TAP } from "@/shared/drawing";
import type { Box } from "@/shared/grid";
import type { Scene } from "@/shared/scene";
import { emptyMarks, type Marks, type Severity } from "./marks";

export type { Side };

export interface AreaData extends Record<string, unknown> {
  label: string;
  unassigned: boolean;
}
export interface DeviceData extends Record<string, unknown> {
  label: string;
  role?: string;
  /** Kind bus: the name of its area, under its own. */
  area?: string;
  /** `name` is the interface id (the handle), `label` what is shown. */
  ports: { name: string; label: string; side: Side; severity?: Severity }[];
}
export interface CloudData extends Record<string, unknown> {
  label: string;
  cloudKind?: string;
}
/** Kind bus: a segment drawn as a bus. */
export interface SegmentData extends Record<string, unknown> {
  label: string;
  /** Its VLAN and networks, those written. */
  detail: string[];
}
export interface EndData extends Record<string, unknown> {
  /** For missing ends: the id that refers to nothing. */
  ref?: string;
  /** For a "?" or "×" not connected yet (not saved). */
  loose?: boolean;
}

export type AreaNode = Node<AreaData, "area">;
export type DeviceNode = Node<DeviceData, "device">;
export type CloudNode = Node<CloudData, "cloud">;
export type SegmentNode = Node<SegmentData, "segment">;
export type UnknownNode = Node<EndData, "unknown">;
export type NoneNode = Node<EndData, "none">;
export type MissingNode = Node<EndData, "missing">;
export type FlowNode = AreaNode | DeviceNode | CloudNode | SegmentNode | UnknownNode | NoneNode | MissingNode;

export interface LinkData extends Record<string, unknown> {
  linkType?: string;
  severity?: Severity;
  label?: string;
  /**
   * For a line going down (or up) with a horizontal part: its lane among the lines whose
   * horizontal parts would overlap, as an offset from the middle (0 alone; -0.5 / 0.5 for two),
   * and how many share them.
   */
  lane?: { offset: number; of: number };
  /** How far apart lanes are, in px. */
  lanePx?: number;
  /** While a node or a line is picked out (focus): whether this line is one of its lines. */
  focus?: "on" | "off";
  /** A line to a bus (kind bus): the interface's host addresses, and where the bus's line is (absolute y). */
  addresses?: string[];
  busY?: number;
  /**
   * A line to a bus on the other side of its device than its port (a port in buses above and
   * below): it leaves from the device's other edge, at this y (absolute), in line with the port.
   */
  fromY?: number;
}
export type FlowEdge = Edge<LinkData>;

/** Handle id of a port (by interface id), or of a side handle of a node without ports. */
export const portHandle = (iface: string) => `p:${iface}`;
export const sideHandle = (side: Side) => `s:${side}`;
/** Handle id of the grip lines are drawn from. */
export const GRIP = "grip";

export function toFlow(scene: Scene, selected: string | null = null, marks: Marks = emptyMarks()): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const { graph, coords } = scene;
  const diagClass = (key: string) => {
    const sev = marks.elements.get(key);
    return sev ? `diag-${sev}` : undefined;
  };
  const box = (key: string): Box | undefined => coords[key];
  /** The frame each frame and item is drawn in (React Flow positions are relative to it). */
  const frameOf = new Map<string, string | null>([
    ...scene.board.frames.map((f) => [f.key, f.parent] as const),
    ...scene.board.items.map((i) => [i.key, i.frame] as const),
  ]);
  const parentOf = (key: string) => {
    const p = frameOf.get(key) ?? null;
    return p !== null && coords[p] ? p : undefined;
  };
  const position = (key: string, b: Box) => {
    const p = parentOf(key);
    const pb = p !== undefined ? coords[p]! : undefined;
    return pb ? { x: b.x - pb.x, y: b.y - pb.y } : { x: b.x, y: b.y };
  };
  /** Absolute centre, to put each port on the side facing the other end. */
  const centre = (key: string) => {
    const b = box(key);
    if (!b) return { x: 0, y: 0, height: 0 };
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, height: b.height };
  };
  /** Left or right for an end beside this node (on the same row), top or bottom otherwise. */
  const sideTowards = (from: string, to: string): Side => {
    const a = centre(from);
    const b = centre(to);
    if (Math.abs(b.y - a.y) < Math.min(a.height, b.height) / 2) return b.x > a.x ? "right" : "left";
    return b.y > a.y ? "bottom" : "top";
  };
  const edgesDrawn = graph.edges.filter((e) => scene.links.has(e.key) && box(e.source) && box(e.target));

  const portSides = new Map<string, Side>();
  /** Where the other ends of a port's links are (several if an interface is used twice). */
  const portTowards = new Map<string, { x: number; y: number }[]>();
  /** Where a line goes from a port: to a bus, straight up or down to it; else to the other end's centre. */
  const towards = (e: (typeof edgesDrawn)[number], node: string, other: string) => {
    const c = centre(other);
    if (e.type !== TAP || node !== e.source) return c;
    return { ...c, x: centre(node).x };
  };
  for (const e of edgesDrawn) {
    for (const [node, port, other] of [[e.source, e.sourcePort, e.target], [e.target, e.targetPort, e.source]] as const) {
      if (port === undefined) continue;
      // The sides the devices were measured with (usecase/scene).
      portSides.set(`${node}#${port}`, scene.sides[`${node}#${port}`] ?? sideTowards(node, other));
      portTowards.set(`${node}#${port}`, [...(portTowards.get(`${node}#${port}`) ?? []), towards(e, node, other)]);
    }
  }
  /**
   * Ports along a side are ordered by where their lines go (left to right, or top to bottom), so
   * that lines leaving one node do not cross each other.
   */
  const along = (key: string, side: Side) => {
    const to = portTowards.get(key) ?? [];
    const sum = to.reduce((t, p) => t + (side === "top" || side === "bottom" ? p.x : p.y), 0);
    return to.length > 0 ? sum / to.length : 0;
  };
  const sortedPorts = (node: string, ports: string[]) => {
    const all = ports.map((name) => ({ name, side: portSides.get(`${node}#${name}`) ?? ("bottom" as Side) }));
    const out = [...all];
    for (const side of ["top", "bottom", "left", "right"] as const) {
      // Each side's ports are sorted among the slots they already take (stable on a tie).
      const slots = all.flatMap((p, i) => (p.side === side ? [i] : []));
      const sorted = slots.map((i) => all[i]!).sort((a, b) => along(`${node}#${a.name}`, side) - along(`${node}#${b.name}`, side));
      slots.forEach((slot, j) => (out[slot] = sorted[j]!));
    }
    return out;
  };

  const nodes: FlowNode[] = [];
  // Parents come before their children (graph.areas is in that order), as React Flow needs.
  for (const a of graph.areas) {
    const b = box(a.key);
    if (!b) continue;
    // The frame of the devices in no area.
    const unassigned = a.index < 0;
    nodes.push({
      id: a.key,
      type: "area",
      position: position(a.key, b),
      width: b.width,
      height: b.height,
      parentId: parentOf(a.key),
      data: { label: a.label, unassigned },
      zIndex: -1,
      selectable: !unassigned,
      selected: a.key === selected,
      className: diagClass(a.key),
    });
  }
  for (const n of graph.nodes) {
    const b = box(n.key);
    if (!b || !scene.items.has(n.key)) continue;
    const common = {
      id: n.key,
      position: position(n.key, b),
      width: b.width,
      height: b.height,
      parentId: parentOf(n.key),
      selected: n.key === selected,
      className: diagClass(n.key),
    };
    switch (n.kind) {
      case "device":
        nodes.push({
          ...common,
          type: "device",
          data: { label: n.label, role: n.role, ...(n.area !== undefined ? { area: n.area } : {}), ports: sortedPorts(n.key, n.ports).map(({ name, side }) => ({
            name,
            label: n.portLabels[name] ?? name,
            side,
            severity: marks.ports.get(`${n.key}#${name}`),
          })),
        },
        });
        break;
      case "cloud":
        nodes.push({ ...common, type: "cloud", data: { label: n.label, cloudKind: n.cloudKind } });
        break;
      case "segment":
        nodes.push({ ...common, type: "segment", data: { label: n.label, detail: n.detail } });
        break;
      case "unknown":
        nodes.push({ ...common, type: "unknown", data: { loose: n.link < 0 } });
        break;
      case "none":
        nodes.push({ ...common, type: "none", data: { loose: n.link < 0 } });
        break;
      case "missing":
        nodes.push({ ...common, type: "missing", data: { ref: n.ref } });
        break;
    }
  }

  /** Where an end of a line is, roughly: ports are spread evenly along their side. */
  const endAt = (node: string, port: string | undefined, other: string): { side: Side; x: number; y: number } | undefined => {
    const b = box(node);
    if (!b) return undefined;
    const side = port !== undefined ? (portSides.get(`${node}#${port}`) ?? "bottom") : sideTowards(node, other);
    let x = b.x + b.width / 2;
    if (port !== undefined) {
      const n = graph.nodes.find((g) => g.key === node);
      const onSide = n?.kind === "device" ? sortedPorts(node, n.ports).filter((p) => p.side === side) : [];
      const i = onSide.findIndex((p) => p.name === port);
      if (i >= 0) x = b.x + (b.width * (i + 1)) / (onSide.length + 1);
    }
    const y = side === "top" ? b.y : side === "bottom" ? b.y + b.height : b.y + b.height / 2;
    return { side, x, y };
  };
  // Lines to a bus go straight up or down to it: they take no lane.
  const lanes = laneOf(
    edgesDrawn.flatMap((e) => {
      if (e.type === TAP) return [];
      const s = endAt(e.source, e.sourcePort, e.target);
      const t = endAt(e.target, e.targetPort, e.source);
      return s && t ? [{ key: e.key, s, t }] : [];
    }),
  );

  const edges: FlowEdge[] = edgesDrawn.map((e) => {
    if (e.type === TAP) {
      const bus = box(e.target)!;
      const device = box(e.source)!;
      const busY = bus.y + bus.height / 2;
      const side = e.sourcePort !== undefined ? portSides.get(`${e.source}#${e.sourcePort}`) : undefined;
      const behind = (side === "bottom" && busY < device.y) || (side === "top" && busY > device.y + device.height);
      const fromY = behind ? (side === "bottom" ? device.y : device.y + device.height) : undefined;
      return {
        id: e.key,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourcePort !== undefined ? portHandle(e.sourcePort) : sideHandle(sideTowards(e.source, e.target)),
        targetHandle: sideHandle(sideTowards(e.target, e.source)),
        type: "tap",
        data: { severity: marks.elements.get(e.key), ...(e.addresses ? { addresses: e.addresses } : {}), busY, ...(fromY !== undefined ? { fromY } : {}) },
        selected: e.key === selected,
      };
    }
    return {
    id: e.key,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourcePort !== undefined ? portHandle(e.sourcePort) : sideHandle(sideTowards(e.source, e.target)),
    targetHandle: e.targetPort !== undefined ? portHandle(e.targetPort) : sideHandle(sideTowards(e.target, e.source)),
    type: "link",
    data: { linkType: e.type, severity: marks.elements.get(e.key), label: e.label, lane: lanes.get(e.key), lanePx: scene.lanePx },
    selected: e.key === selected,
  };
  });
  return { nodes, edges };
}

/**
 * Lines whose ends are closer than this (sideways) have no horizontal part, so take no lane: they
 * are joined by a gentle S (two corners of 0.5rem would not fit in the step).
 */
export const STRAIGHT_PX = 16;

/**
 * Lanes for the horizontal parts of lines going down from the bottom of one node to the top of
 * another (or up): drawn halfway down, lines would lie on each other where their spans overlap.
 * Those are spread into lanes, ordered so that lines leaving one node do not cross: of the lines
 * going right, the one starting further left turns lower (it passes under the others' turns), and
 * the other way round for lines going left.
 */
export function laneOf(
  lines: { key: string; s: { side: Side; x: number; y: number }; t: { side: Side; x: number; y: number } }[],
): Map<string, { offset: number; of: number }> {
  const vertical = (side: Side) => side === "top" || side === "bottom";
  const runs = lines.flatMap(({ key, s, t }) => {
    if (!vertical(s.side) || !vertical(t.side) || s.side === t.side) return [];
    // From the upper end down.
    const [a, b] = s.y <= t.y ? [s, t] : [t, s];
    if (Math.abs(b.x - a.x) < STRAIGHT_PX) return [];
    return [{ key, mid: (a.y + b.y) / 2, from: a.x, to: b.x }];
  });
  const out = new Map<string, { offset: number; of: number }>();
  const done = new Set<string>();
  const overlap = (p: (typeof runs)[number], q: (typeof runs)[number]) =>
    Math.abs(p.mid - q.mid) < 1 && Math.min(p.from, p.to) < Math.max(q.from, q.to) && Math.min(q.from, q.to) < Math.max(p.from, p.to);
  for (const first of runs) {
    if (done.has(first.key)) continue;
    // The lines whose horizontal parts would touch, directly or through others.
    const group = [first];
    done.add(first.key);
    for (let i = 0; i < group.length; i++) {
      for (const r of runs) {
        if (!done.has(r.key) && overlap(group[i]!, r)) {
          group.push(r);
          done.add(r.key);
        }
      }
    }
    // Going right first, the one starting furthest right on top; then going left, the one
    // starting furthest left on top.
    const rank = (r: (typeof runs)[number]) => (r.to > r.from ? [0, -r.from] : [1, r.from]);
    group.sort((p, q) => rank(p)[0]! - rank(q)[0]! || rank(p)[1]! - rank(q)[1]!);
    group.forEach((r, i) => out.set(r.key, { offset: i - (group.length - 1) / 2, of: group.length }));
  }
  return out;
}

/**
 * What to pick out for `focus` (a node hovered or selected, or a selected line), so one can see
 * which devices a device is joined to: the lines of the node (or the line itself),
 * and the nodes at their other ends. Nothing for anything else (e.g. an area frame).
 */
export function focusOf(edges: { id: string; source: string; target: string }[], focus: string | null): { lines: Set<string>; nodes: Set<string> } | null {
  if (focus === null) return null;
  const line = edges.find((e) => e.id === focus);
  if (line) return { lines: new Set([line.id]), nodes: new Set([line.source, line.target]) };
  const mine = edges.filter((e) => e.source === focus || e.target === focus);
  if (mine.length === 0) return null;
  return { lines: new Set(mine.map((e) => e.id)), nodes: new Set(mine.map((e) => (e.source === focus ? e.target : e.source))) };
}
