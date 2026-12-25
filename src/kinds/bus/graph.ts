// drawnw → what kind "bus" draws (spec layout/spec.md §4 bus): segments as buses, devices, and a
// line from each interface to each bus it is in with an address in the bus's network. Everything, before `show` picks. Any document can be
// drawn: what does not fit is left out, not rejected.
import { type AreaFrame, type Graph, type GraphEdge, type GraphNode, TAP } from "@/shared/drawing";
import { isObject, items, str } from "@/model/draft";
import { itemKeys } from "@/model/keys";
import { UNASSIGNED } from "@/kinds/diagram/graph";
import { ipv4Host, ipv6Host } from "./address";

type Device = Extract<GraphNode, { kind: "device" }>;
type Segment = Extract<GraphNode, { kind: "segment" }>;

/** What a bus shows after its name: `VLAN <vlan>`, then its networks, those written. */
function detailOf(segment: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (typeof segment.vlan === "number") out.push(`VLAN ${segment.vlan}`);
  for (const k of ["ipv4", "ipv6"] as const) {
    const v = str(segment[k]);
    if (v !== undefined) out.push(v);
  }
  return out;
}

/**
 * The areas, parents first, for picking devices by area (they are not frames here): an area whose
 * parents loop back, or name no area, is at the top.
 */
function areasOf(doc: unknown): AreaFrame[] {
  const keys = itemKeys(doc, "area");
  const list = items(doc, "areas").map((a, i) => {
    const o = isObject(a) ? a : {};
    const id = str(o.id);
    return { key: keys[i]!, index: i, id, label: str(o.name) ?? id ?? `(areas[${i}])`, parentId: str(o.parent) };
  });
  const byId = new Map<string, (typeof list)[number]>();
  for (const a of list) if (a.id !== undefined && !byId.has(a.id)) byId.set(a.id, a);
  const parentOf = (a: (typeof list)[number]) => {
    const seen = new Set<string>([a.key]);
    for (let p = a.parentId !== undefined ? byId.get(a.parentId) : undefined; p; p = p.parentId !== undefined ? byId.get(p.parentId) : undefined) {
      if (seen.has(p.key)) return undefined;
      seen.add(p.key);
    }
    return a.parentId !== undefined ? byId.get(a.parentId)?.key : undefined;
  };
  const frames: AreaFrame[] = list.map((a) => ({ key: a.key, index: a.index, id: a.id, label: a.label, parent: parentOf(a) }));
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

export function toBusGraph(doc: unknown): Graph {
  const areas = areasOf(doc);
  // Areas, devices and segments are found by the first item with the id, as the checker reports duplicates.
  const areaById = new Map<string, AreaFrame>();
  for (const a of [...areas].sort((x, y) => x.index - y.index)) if (a.id !== undefined && !areaById.has(a.id)) areaById.set(a.id, a);

  const segmentKeys = itemKeys(doc, "segment");
  const segments: Segment[] = items(doc, "segments").map((s, i) => {
    const o = isObject(s) ? s : {};
    const id = str(o.id);
    return { kind: "segment", key: segmentKeys[i]!, index: i, id, label: str(o.name) ?? id ?? `(segments[${i}])`, detail: detailOf(o) };
  });
  const segmentById = new Map<string, { node: Segment; value: Record<string, unknown> }>();
  items(doc, "segments").forEach((s, i) => {
    const node = segments[i]!;
    if (node.id !== undefined && !segmentById.has(node.id)) segmentById.set(node.id, { node, value: isObject(s) ? s : {} });
  });

  const deviceKeys = itemKeys(doc, "device");
  const edges: GraphEdge[] = [];
  const devices: Device[] = items(doc, "devices").map((d, i) => {
    const o = isObject(d) ? d : {};
    const id = str(o.id);
    const area = str(o.area);
    const home = area !== undefined ? areaById.get(area) : undefined;
    const device: Device = {
      kind: "device",
      key: deviceKeys[i]!,
      index: i,
      id,
      role: str(o.role),
      label: str(o.name) ?? id ?? `(devices[${i}])`,
      parent: home?.key ?? UNASSIGNED,
      ports: [],
      portLabels: {},
      ...(home ? { area: home.label } : {}),
    };
    // A line from each interface (the first with its id, as for U-2) to each bus it is in with an address.
    const seen = new Set<string>();
    for (const f of Array.isArray(o.interfaces) ? o.interfaces : []) {
      const iface = isObject(f) ? f : {};
      const fid = str(iface.id);
      if (fid === undefined || seen.has(fid)) continue;
      seen.add(fid);
      const joined = [...new Set(Array.isArray(iface.segments) ? iface.segments.flatMap((x) => (str(x) !== undefined ? [x as string] : [])) : [])];
      for (const sid of joined) {
        const segment = segmentById.get(sid);
        if (!segment) continue;
        // Only an interface with an address in the segment's network (B-4); only those addresses shown.
        const v4 = str(iface.ipv4);
        const v6 = str(iface.ipv6);
        const addresses = [v4 !== undefined ? ipv4Host(v4, str(segment.value.ipv4)) : undefined, v6 !== undefined ? ipv6Host(v6, str(segment.value.ipv6)) : undefined].filter(
          (a): a is string => a !== undefined,
        );
        if (addresses.length === 0) continue;
        if (!device.ports.includes(fid)) {
          device.ports.push(fid);
          device.portLabels[fid] = str(iface.name) ?? fid;
        }
        const n = edges.length;
        edges.push({ key: `tap:${n}`, index: n, type: TAP, source: device.key, sourcePort: fid, target: segment.node.key, addresses });
      }
    }
    return device;
  });
  return { areas, nodes: [...segments, ...devices], edges };
}
