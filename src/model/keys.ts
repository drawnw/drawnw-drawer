// Identifiers of diagram elements.
//
//   area:<id> / device:<id> / cloud:<id> / segment:<id>   items with a unique id
//   area@<i> / device@<i> / cloud@<i> / segment@<i>      items without an id, or whose id is duplicated
//   link:<i>                               links[i]
//   tap:<n>                                a line from an interface to a bus (kind bus), the n-th
//   unknown:<device>/<interface>           the "?" at the far end of that interface
//   unknown@<link>/<end>                   any other "?" (e.g. both ends unknown)
//   none:<device>/<interface>              the "×" (no connection) at the far end of that interface
//   none@<link>/<end>                      any other "×"
//   <node key>#<interface>                 a port (by interface id)
import { isObject, items, str } from "./draft";

export type NodeKind = "area" | "device" | "cloud" | "segment";

const COLLECTION: Record<NodeKind, string> = { area: "areas", device: "devices", cloud: "clouds", segment: "segments" };

/** Keys of the items of one collection, by index. */
export function itemKeys(doc: unknown, kind: NodeKind): string[] {
  const list = items(doc, COLLECTION[kind]);
  const ids = list.map((it) => (isObject(it) ? str(it.id) : undefined));
  const count = new Map<string, number>();
  for (const id of ids) if (id !== undefined) count.set(id, (count.get(id) ?? 0) + 1);
  return ids.map((id, i) => (id !== undefined && count.get(id) === 1 ? `${kind}:${id}` : `${kind}@${i}`));
}

export function linkKey(index: number): string {
  return `link:${index}`;
}

export function portKey(nodeKey: string, iface: string): string {
  return `${nodeKey}#${iface}`;
}

/** Endpoint, as far as it can be read. */
export type EndpointRef =
  | { kind: "device"; device: string; interface: string }
  | { kind: "cloud"; cloud: string }
  | { kind: "unknown" }
  | { kind: "none" }
  | { kind: "invalid" };

/** Endpoints that stand for no device: drawn as a "?" or a "×" node of their own. */
export type Placeholder = "unknown" | "none";

export function readEndpoint(ep: unknown): EndpointRef {
  if (!isObject(ep)) return { kind: "invalid" };
  if (ep.unknown === true) return { kind: "unknown" };
  if (ep.none === true) return { kind: "none" };
  const cloud = str(ep.cloud);
  if (cloud !== undefined) return { kind: "cloud", cloud };
  const device = str(ep.device);
  const iface = str(ep.interface);
  if (device !== undefined && iface !== undefined) return { kind: "device", device, interface: iface };
  return { kind: "invalid" };
}

/**
 * Keys of the "?" and "×" nodes: one per `{ unknown: true }` / `{ none: true }` endpoint, as
 * `"<link>/<end>" -> key`.
 */
export function placeholderKeys(doc: unknown): Map<string, string> {
  const candidates: { at: string; kind: Placeholder; key: string | undefined }[] = [];
  items(doc, "links").forEach((link, i) => {
    const eps = isObject(link) && Array.isArray(link.endpoints) ? link.endpoints : [];
    eps.forEach((ep, end) => {
      const kind = readEndpoint(ep).kind;
      if (kind !== "unknown" && kind !== "none") return;
      const other = readEndpoint(eps[1 - end]);
      candidates.push({
        at: `${i}/${end}`,
        kind,
        key: other.kind === "device" ? `${kind}:${other.device}/${other.interface}` : undefined,
      });
    });
  });
  const count = new Map<string, number>();
  for (const c of candidates) if (c.key) count.set(c.key, (count.get(c.key) ?? 0) + 1);
  return new Map(
    candidates.map((c) => [c.at, c.key && count.get(c.key) === 1 ? c.key : `${c.kind}@${c.at}`]),
  );
}

const KIND_COLLECTION = { area: "areas", device: "devices", cloud: "clouds", segment: "segments" } as const;

/** Where an area / device / cloud / segment / link key points in the document, if it still does. */
export function resolveKey(
  doc: unknown,
  key: string,
): { collection: "areas" | "devices" | "clouds" | "segments" | "links"; index: number } | null {
  const link = /^link:(\d+)$/.exec(key);
  if (link) {
    const index = Number(link[1]);
    return index < items(doc, "links").length ? { collection: "links", index } : null;
  }
  const m = /^(area|device|cloud|segment)[:@]/.exec(key);
  if (!m) return null;
  const kind = m[1] as NodeKind;
  const index = itemKeys(doc, kind).indexOf(key);
  return index >= 0 ? { collection: KIND_COLLECTION[kind], index } : null;
}
