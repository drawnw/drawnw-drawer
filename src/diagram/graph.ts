// drawnw → the diagram's graph. Independent of React Flow and of the layout.
// Any document can be drawn: elements that do not fit are placed, not rejected.
import { isObject, items, str } from "@/model/draft";
import { itemKeys, linkKey, readEndpoint, unknownKeys } from "@/model/keys";

/** The frame for devices without a (known) site. */
export const UNASSIGNED = "site:?";

export interface SiteFrame {
  key: string;
  /** Index in `sites`, or -1 for the unassigned frame. */
  index: number;
  id?: string;
  label: string;
}

export type GraphNode =
  | { kind: "device"; key: string; index: number; id?: string; role?: string; label: string; parent: string; ports: string[] }
  | { kind: "cloud"; key: string; index: number; id?: string; label: string; cloudKind?: string }
  /**
   * "?": one per `{ unknown: true }` endpoint, next to the other end; or a "?"
   * placed from the parts list and not connected yet (`link` -1, not saved).
   */
  | { kind: "unknown"; key: string; link: number; end: number; parent?: string }
  /** The end of a link whose endpoint refers to nothing, or is malformed. */
  | { kind: "missing"; key: string; link: number; end: number; ref?: string; parent?: string };

export interface GraphEdge {
  key: string;
  index: number;
  type?: string;
  source: string;
  target: string;
  /** Port names on device ends. */
  sourcePort?: string;
  targetPort?: string;
  /** `links[].label`: the label on the cable. */
  label?: string;
}

export interface Graph {
  sites: SiteFrame[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export function toGraph(doc: unknown, looseUnknowns: readonly string[] = []): Graph {
  const siteKeys = itemKeys(doc, "site");
  const sites: SiteFrame[] = items(doc, "sites").map((s, i) => {
    const id = isObject(s) ? str(s.id) : undefined;
    const name = isObject(s) ? str(s.name) : undefined;
    return { key: siteKeys[i]!, index: i, id, label: name ?? id ?? `(sites[${i}])` };
  });
  const siteById = new Map<string, string>();
  for (const s of sites) if (s.id !== undefined && !siteById.has(s.id)) siteById.set(s.id, s.key);

  // Devices (and clouds) are found by the first item with the id, as the checker reports duplicates.
  const deviceKeys = itemKeys(doc, "device");
  const devices = items(doc, "devices").map((d, i) => {
    const o = isObject(d) ? d : {};
    const id = str(o.id);
    const site = str(o.site);
    return {
      kind: "device" as const,
      key: deviceKeys[i]!,
      index: i,
      id,
      role: str(o.role),
      label: id ?? `(devices[${i}])`,
      parent: (site !== undefined && siteById.get(site)) || UNASSIGNED,
      ports: [] as string[],
    };
  });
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

  const unknowns = unknownKeys(doc);
  const extra: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  items(doc, "links").forEach((link, i) => {
    const o = isObject(link) ? link : {};
    const eps = Array.isArray(o.endpoints) ? o.endpoints : [];
    const refs = [readEndpoint(eps[0]), readEndpoint(eps[1])];
    // The frame of the device on the other end, to put a "?" or a missing end next to it.
    const nearFrame = (end: number) => {
      const other = refs[1 - end]!;
      return other.kind === "device" ? deviceById.get(other.device)?.parent : undefined;
    };
    const ends = refs.map((ref, end) => {
      if (ref.kind === "device") {
        const d = deviceById.get(ref.device);
        if (d) {
          if (!d.ports.includes(ref.interface)) d.ports.push(ref.interface);
          return { node: d.key, port: ref.interface };
        }
      } else if (ref.kind === "cloud") {
        const c = cloudById.get(ref.cloud);
        if (c) return { node: c };
      } else if (ref.kind === "unknown") {
        const key = unknowns.get(`${i}/${end}`)!;
        extra.push({ kind: "unknown", key, link: i, end, parent: nearFrame(end) });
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
    sites.push({ key: UNASSIGNED, index: -1, label: "" });
  }
  const loose: GraphNode[] = looseUnknowns.map((key) => ({ kind: "unknown", key, link: -1, end: -1 }));
  return { sites, nodes: [...devices, ...clouds, ...extra, ...loose], edges };
}
