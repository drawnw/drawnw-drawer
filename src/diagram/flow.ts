// Graph + positions → React Flow nodes and edges.
import type { Edge, Node } from "@xyflow/react";
import type { Positions } from "@/layout/elk";
import { type Graph, type GraphNode, UNASSIGNED } from "./graph";
import { emptyMarks, type Marks, type Severity } from "./marks";

export type Side = "top" | "bottom" | "left" | "right";

export interface SiteData extends Record<string, unknown> {
  label: string;
  unassigned: boolean;
}
export interface DeviceData extends Record<string, unknown> {
  label: string;
  role?: string;
  ports: { name: string; side: Side; severity?: Severity }[];
}
export interface CloudData extends Record<string, unknown> {
  label: string;
  cloudKind?: string;
}
export interface EndData extends Record<string, unknown> {
  /** For missing ends: the id that refers to nothing. */
  ref?: string;
  /** For a "?" not connected yet (not saved). */
  loose?: boolean;
}

export type SiteNode = Node<SiteData, "site">;
export type DeviceNode = Node<DeviceData, "device">;
export type CloudNode = Node<CloudData, "cloud">;
export type UnknownNode = Node<EndData, "unknown">;
export type MissingNode = Node<EndData, "missing">;
export type FlowNode = SiteNode | DeviceNode | CloudNode | UnknownNode | MissingNode;

export interface LinkData extends Record<string, unknown> {
  linkType?: string;
  severity?: Severity;
  label?: string;
}
export type FlowEdge = Edge<LinkData>;

/** Handle id of a port, or of the top / bottom handle of a node without ports. */
export const portHandle = (name: string) => `p:${name}`;
export const sideHandle = (side: Side) => `s:${side}`;
/** Handle id of the grip lines are drawn from. */
export const GRIP = "grip";

function parentOf(n: GraphNode): string | undefined {
  return n.kind === "cloud" ? undefined : n.parent;
}

export function toFlow(
  graph: Graph,
  positions: Positions,
  selected: string | null = null,
  marks: Marks = emptyMarks(),
): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const diagClass = (key: string) => {
    const sev = marks.elements.get(key);
    return sev ? `diag-${sev}` : undefined;
  };
  const siteKeys = new Set(graph.sites.map((s) => s.key));
  const parent = new Map<string, string | undefined>();
  for (const n of graph.nodes) {
    const p = parentOf(n);
    parent.set(n.key, p !== undefined && siteKeys.has(p) ? p : undefined);
  }
  /** Absolute centre, to put each port on the side facing the other end. */
  const centre = (key: string) => {
    const b = positions.get(key);
    if (!b) return { x: 0, y: 0, height: 0 };
    const p = parent.get(key) ? positions.get(parent.get(key)!) : undefined;
    return { x: b.x + b.width / 2 + (p?.x ?? 0), y: b.y + b.height / 2 + (p?.y ?? 0), height: b.height };
  };
  /** Left or right for an end beside this node (on the same row), top or bottom otherwise. */
  const sideTowards = (from: string, to: string): Side => {
    const a = centre(from);
    const b = centre(to);
    if (Math.abs(b.y - a.y) < Math.min(a.height, b.height) / 2) return b.x > a.x ? "right" : "left";
    return b.y > a.y ? "bottom" : "top";
  };

  const portSides = new Map<string, Side>();
  for (const e of graph.edges) {
    if (e.sourcePort !== undefined) portSides.set(`${e.source}#${e.sourcePort}`, sideTowards(e.source, e.target));
    if (e.targetPort !== undefined) portSides.set(`${e.target}#${e.targetPort}`, sideTowards(e.target, e.source));
  }

  const nodes: FlowNode[] = [];
  for (const s of graph.sites) {
    const b = positions.get(s.key);
    if (!b) continue;
    nodes.push({
      id: s.key,
      type: "site",
      position: { x: b.x, y: b.y },
      width: b.width,
      height: b.height,
      data: { label: s.label, unassigned: s.key === UNASSIGNED },
      zIndex: -1,
      selectable: s.key !== UNASSIGNED,
      selected: s.key === selected,
      className: diagClass(s.key),
    });
  }
  for (const n of graph.nodes) {
    const b = positions.get(n.key);
    if (!b) continue;
    const common = {
      id: n.key,
      position: { x: b.x, y: b.y },
      width: b.width,
      height: b.height,
      parentId: parent.get(n.key),
      selected: n.key === selected,
      className: diagClass(n.key),
    };
    switch (n.kind) {
      case "device":
        nodes.push({
          ...common,
          type: "device",
          data: { label: n.label, role: n.role, ports: n.ports.map((name) => ({
            name,
            side: portSides.get(`${n.key}#${name}`) ?? "bottom",
            severity: marks.ports.get(`${n.key}#${name}`),
          })),
        },
        });
        break;
      case "cloud":
        nodes.push({ ...common, type: "cloud", data: { label: n.label, cloudKind: n.cloudKind } });
        break;
      case "unknown":
        nodes.push({ ...common, type: "unknown", data: { loose: n.link < 0 } });
        break;
      case "missing":
        nodes.push({ ...common, type: "missing", data: { ref: n.ref } });
        break;
    }
  }

  const edges: FlowEdge[] = graph.edges.map((e) => ({
    id: e.key,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourcePort !== undefined ? portHandle(e.sourcePort) : sideHandle(sideTowards(e.source, e.target)),
    targetHandle: e.targetPort !== undefined ? portHandle(e.targetPort) : sideHandle(sideTowards(e.target, e.source)),
    type: "link",
    data: { linkType: e.type, severity: marks.elements.get(e.key), label: e.label },
    selected: e.key === selected,
  }));
  return { nodes, edges };
}
