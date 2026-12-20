// drawnw → the diagram's graph. Independent of React Flow and of the layout.
// Any document can be drawn: elements that do not fit are placed, not rejected.
import { isObject, items, str } from "@/model/draft";
import { itemKeys, linkKey, type Placeholder, placeholderKeys, readEndpoint } from "@/model/keys";

/** The frame for devices without a (known) area. */
export const UNASSIGNED = "area:?";

export interface AreaFrame {
  key: string;
  /** Index in `areas`, or -1 for the unassigned frame. */
  index: number;
  id?: string;
  label: string;
  /**
   * Key of the frame this one is drawn in (`areas[].parent`). None at the top, and also when the
   * parent is not an area or the parents loop back (R-8, A-1): such an area is drawn at the top.
   */
  parent?: string;
}

export type GraphNode =
  | {
      kind: "device";
      key: string;
      index: number;
      id?: string;
      role?: string;
      label: string;
      parent: string;
      /** Interface ids with a link (the handles). */
      ports: string[];
      /** What each port is labelled with: the interface's `name`, else its id. */
      portLabels: Record<string, string>;
    }
  | { kind: "cloud"; key: string; index: number; id?: string; label: string; cloudKind?: string }
  /**
   * "?" and "×" (no connection): one per `{ unknown: true }` / `{ none: true }`
   * endpoint, next to the other end; or one placed from the parts list and not connected yet
   * (`link` -1, not saved).
   */
  | { kind: Placeholder; key: string; link: number; end: number; parent?: string }
  /** The end of a link whose endpoint refers to nothing, or is malformed. */
  | { kind: "missing"; key: string; link: number; end: number; ref?: string; parent?: string };

export interface GraphEdge {
  key: string;
  index: number;
  type?: string;
  source: string;
  target: string;
  /** Interface ids on device ends. */
  sourcePort?: string;
  targetPort?: string;
  /** `links[].label`: the label on the cable. */
  label?: string;
}

export interface Graph {
  /** Area frames, parents before their children. */
  areas: AreaFrame[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Keys of loose "?" / "×" placed from the parts list (ui store): `loose:<kind>:<n>`. */
export function looseKind(key: string): Placeholder {
  return key.startsWith("loose:none:") ? "none" : "unknown";
}

/** True for the "?" and "×" nodes. */
export function isPlaceholder(n: GraphNode | undefined): n is Extract<GraphNode, { kind: Placeholder }> {
  return n?.kind === "unknown" || n?.kind === "none";
}

/**
 * The frame an area frame or a node is drawn in, or undefined at the top. Clouds are always at
 * the top; a node whose frame is not drawn falls back to the top.
 */
export function containerOf(graph: Graph, key: string): string | undefined {
  const area = graph.areas.find((a) => a.key === key);
  if (area) return area.parent;
  const n = graph.nodes.find((x) => x.key === key);
  const parent = n && n.kind !== "cloud" ? n.parent : undefined;
  return parent !== undefined && graph.areas.some((a) => a.key === parent) ? parent : undefined;
}

/** The frames `key` is in, innermost first. */
export function framesOf(graph: Graph, key: string): string[] {
  const out: string[] = [];
  for (let k = containerOf(graph, key); k !== undefined; k = containerOf(graph, k)) out.push(k);
  return out;
}

function areaFrames(doc: unknown): AreaFrame[] {
  const keys = itemKeys(doc, "area");
  const list = items(doc, "areas").map((a, i) => {
    const o = isObject(a) ? a : {};
    const id = str(o.id);
    return { key: keys[i]!, index: i, id, label: str(o.name) ?? id ?? `(areas[${i}])`, parentId: str(o.parent) };
  });
  const byId = new Map<string, (typeof list)[number]>();
  for (const a of list) if (a.id !== undefined && !byId.has(a.id)) byId.set(a.id, a);
  const declared = (a: (typeof list)[number]) => (a.parentId !== undefined ? byId.get(a.parentId) : undefined);
  /** True when following the parents from `a` comes back to `a`. */
  const inLoop = (a: (typeof list)[number]) => {
    const seen = new Set<string>();
    for (let p = declared(a); p; p = declared(p)) {
      if (p === a) return true;
      if (seen.has(p.key)) return false;
      seen.add(p.key);
    }
    return false;
  };
  const frames: AreaFrame[] = list.map((a) => {
    const p = declared(a);
    return { key: a.key, index: a.index, id: a.id, label: a.label, parent: p && !inLoop(a) ? p.key : undefined };
  });
  // Parents first, so a frame can be laid out and drawn after the one it is in.
  const byKey = new Map(frames.map((f) => [f.key, f]));
  const out: AreaFrame[] = [];
  const done = new Set<string>();
  const visit = (f: AreaFrame) => {
    if (done.has(f.key)) return;
    done.add(f.key);
    if (f.parent !== undefined) visit(byKey.get(f.parent)!);
    out.push(f);
  };
  frames.forEach(visit);
  return out;
}

/** A device's interface names by id (the first interface with the id, as for U-2). */
function namesOf(device: unknown): Map<string, string | undefined> {
  const out = new Map<string, string | undefined>();
  for (const f of isObject(device) && Array.isArray(device.interfaces) ? device.interfaces : []) {
    const id = isObject(f) ? str(f.id) : undefined;
    if (id !== undefined && !out.has(id)) out.set(id, str((f as Record<string, unknown>).name));
  }
  return out;
}

/**
 * `loosePlaceholders` are the "?" / "×" placed from the parts list and not connected yet (never
 * saved); `looseAreas` the area each was put in (by id), drawn in that area's frame like a device.
 */
export function toGraph(doc: unknown, loosePlaceholders: readonly string[] = [], looseAreas: Readonly<Record<string, string>> = {}): Graph {
  const areas = areaFrames(doc);
  const areaById = new Map<string, string>();
  for (const a of [...areas].sort((x, y) => x.index - y.index)) if (a.id !== undefined && !areaById.has(a.id)) areaById.set(a.id, a.key);

  // Devices (and clouds) are found by the first item with the id, as the checker reports duplicates.
  const deviceKeys = itemKeys(doc, "device");
  const devices = items(doc, "devices").map((d, i) => {
    const o = isObject(d) ? d : {};
    const id = str(o.id);
    const area = str(o.area);
    return {
      kind: "device" as const,
      key: deviceKeys[i]!,
      index: i,
      id,
      role: str(o.role),
      label: str(o.name) ?? id ?? `(devices[${i}])`,
      parent: (area !== undefined && areaById.get(area)) || UNASSIGNED,
      ports: [] as string[],
      portLabels: {} as Record<string, string>,
    };
  });
  const interfaceNames = items(doc, "devices").map(namesOf);
  const deviceById = new Map<string, (typeof devices)[number]>();
  for (const d of devices) if (d.id !== undefined && !deviceById.has(d.id)) deviceById.set(d.id, d);

  const cloudKeys = itemKeys(doc, "cloud");
  const clouds = items(doc, "clouds").map((c, i) => {
    const o = isObject(c) ? c : {};
    const id = str(o.id);
    return { kind: "cloud" as const, key: cloudKeys[i]!, index: i, id, label: str(o.name) ?? id ?? `(clouds[${i}])`, cloudKind: str(o.kind) };
  });
  const cloudById = new Map<string, string>();
  for (const c of clouds) if (c.id !== undefined && !cloudById.has(c.id)) cloudById.set(c.id, c.key);

  const placeholders = placeholderKeys(doc);
  const extra: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  items(doc, "links").forEach((link, i) => {
    const o = isObject(link) ? link : {};
    const eps = Array.isArray(o.endpoints) ? o.endpoints : [];
    const refs = [readEndpoint(eps[0]), readEndpoint(eps[1])];
    // The frame of the device on the other end, to put a "?", "×" or missing end next to it.
    const nearFrame = (end: number) => {
      const other = refs[1 - end]!;
      return other.kind === "device" ? deviceById.get(other.device)?.parent : undefined;
    };
    const ends = refs.map((ref, end) => {
      if (ref.kind === "device") {
        const d = deviceById.get(ref.device);
        if (d) {
          if (!d.ports.includes(ref.interface)) {
            d.ports.push(ref.interface);
            d.portLabels[ref.interface] = interfaceNames[d.index]!.get(ref.interface) ?? ref.interface;
          }
          return { node: d.key, port: ref.interface };
        }
      } else if (ref.kind === "cloud") {
        const c = cloudById.get(ref.cloud);
        if (c) return { node: c };
      } else if (ref.kind === "unknown" || ref.kind === "none") {
        const key = placeholders.get(`${i}/${end}`)!;
        extra.push({ kind: ref.kind, key, link: i, end, parent: nearFrame(end) });
        return { node: key };
      }
      const key = `missing@${i}/${end}`;
      const target = ref.kind === "device" ? ref.device : ref.kind === "cloud" ? ref.cloud : undefined;
      extra.push({ kind: "missing", key, link: i, end, ref: target, parent: nearFrame(end) });
      return { node: key };
    });
    edges.push({
      key: linkKey(i),
      index: i,
      type: str(o.type),
      source: ends[0]!.node,
      target: ends[1]!.node,
      sourcePort: ends[0]!.port,
      targetPort: ends[1]!.port,
      label: str(o.label) || undefined,
    });
  });

  if (devices.some((d) => d.parent === UNASSIGNED) || extra.some((n) => "parent" in n && n.parent === UNASSIGNED)) {
    areas.push({ key: UNASSIGNED, index: -1, label: "" });
  }
  const loose: GraphNode[] = loosePlaceholders.map((key) => {
    const area = looseAreas[key];
    const parent = area !== undefined ? areaById.get(area) : undefined;
    return { kind: looseKind(key), key, link: -1, end: -1, ...(parent ? { parent } : {}) };
  });
  return { areas, nodes: [...devices, ...clouds, ...extra, ...loose], edges };
}
