// Editing operations, each turned into DocOps. Nothing here judges whether the
// result is valid: references may dangle, required fields may be missing.
import type { DocOp } from "./docop";
import { pointer } from "./docop";
import { type Collection, isObject, items, indexOfId, arr } from "./draft";
import { nextId } from "./ids";
import { readEndpoint } from "./keys";

export const DEVICE_ROLES = [
  "router",
  "l3switch",
  "l2switch",
  "firewall",
  "loadbalancer",
  "wireless-controller",
  "ap",
  "server",
  "client",
  "other",
] as const;
export type DeviceRole = (typeof DEVICE_ROLES)[number];

export type LinkType = "cable" | "wireless" | "carrier";

/** An endpoint to connect. */
export type EndpointInput =
  | { device: string; interface: string }
  | { cloud: string }
  | { unknown: true }
  | { none: true };

export interface Added {
  ops: DocOp[];
  id: string;
}

/** Appends to a top-level collection, creating it if it is missing (or not an array). */
function append(doc: unknown, key: string, value: unknown): DocOp {
  const list = isObject(doc) ? doc[key] : undefined;
  return Array.isArray(list)
    ? { op: "insert", pointer: pointer(key, "-"), value }
    : { op: "set", pointer: pointer(key), value: [value] };
}

/** A new area; inside `parent` when it is dropped on another area's frame. */
export function addArea(doc: unknown, parent?: string): Added {
  const id = nextId(doc, "area");
  const area: Record<string, unknown> = { id };
  if (parent !== undefined) area.parent = parent;
  return { id, ops: [append(doc, "areas", area)] };
}

export function addDevice(doc: unknown, role: DeviceRole, area?: string): Added {
  const id = nextId(doc, role === "other" ? "device" : role);
  const device: Record<string, unknown> = { id };
  if (area !== undefined) device.area = area;
  device.role = role;
  return { id, ops: [append(doc, "devices", device)] };
}

export function addCloud(doc: unknown): Added {
  const id = nextId(doc, "cloud");
  return { id, ops: [append(doc, "clouds", { id })] };
}

export function addCircuit(doc: unknown): Added {
  const id = nextId(doc, "circuit");
  return { id, ops: [append(doc, "circuits", { id })] };
}

export function addSegment(doc: unknown, areas: string[]): Added {
  const id = nextId(doc, "segment");
  return { id, ops: [append(doc, "segments", { id, areas })] };
}

/**
 * Declares interfaces that are not yet in the device's `interfaces`.
 * Unknown devices are skipped: there is nothing to declare them on.
 */
export function declareInterfaces(doc: unknown, eps: readonly EndpointInput[]): DocOp[] {
  const ops: DocOp[] = [];
  const pending = new Map<number, string[]>();
  for (const ep of eps) {
    if (!("device" in ep)) continue;
    const i = indexOfId(doc, "devices", ep.device);
    if (i < 0) continue;
    const declared = arr((items(doc, "devices")[i] as Record<string, unknown>).interfaces).some(
      (it) => isObject(it) && it.id === ep.interface,
    );
    const ids = pending.get(i) ?? [];
    if (!declared && !ids.includes(ep.interface)) ids.push(ep.interface);
    pending.set(i, ids);
  }
  for (const [i, ids] of pending) {
    if (ids.length === 0) continue;
    const device = items(doc, "devices")[i] as Record<string, unknown>;
    if (Array.isArray(device.interfaces)) {
      for (const id of ids) ops.push({ op: "insert", pointer: pointer("devices", i, "interfaces", "-"), value: { id } });
    } else {
      ops.push({ op: "set", pointer: pointer("devices", i, "interfaces"), value: ids.map((id) => ({ id })) });
    }
  }
  return ops;
}

/**
 * Puts a device's interface in a segment (kind bus: a line drawn to a bus): adds the segment to the
 * interface's `segments`, and sets `fields` on it (its address in the segment), declaring the
 * interface if the device has none with that id.
 */
export function joinSegment(doc: unknown, device: number, iface: string, segment: string, fields: Record<string, string> = {}): DocOp[] {
  const d = items(doc, "devices")[device];
  if (!isObject(d)) return [];
  const list = arr(d.interfaces);
  const at = list.findIndex((f) => isObject(f) && f.id === iface);
  if (at < 0) {
    const value = { id: iface, ...fields, segments: [segment] };
    return [Array.isArray(d.interfaces) ? { op: "insert", pointer: pointer("devices", device, "interfaces", "-"), value } : { op: "set", pointer: pointer("devices", device, "interfaces"), value: [value] }];
  }
  const f = list[at] as Record<string, unknown>;
  const ops: DocOp[] = Object.entries(fields)
    .filter(([k, v]) => f[k] !== v)
    .map(([k, v]) => ({ op: "set", pointer: pointer("devices", device, "interfaces", at, k), value: v }));
  if (arr(f.segments).includes(segment)) return ops;
  ops.push(
    Array.isArray(f.segments)
      ? { op: "insert", pointer: pointer("devices", device, "interfaces", at, "segments", "-"), value: segment }
      : { op: "set", pointer: pointer("devices", device, "interfaces", at, "segments"), value: [segment] },
  );
  return ops;
}

/**
 * Takes a device's interface out of a segment (kind bus: a line to a bus deleted): every entry of
 * the segment in the interface's `segments` (the first interface with the id, as for U-2). A list
 * left empty goes.
 */
export function leaveSegment(doc: unknown, device: number, iface: string, segment: string): DocOp[] {
  const d = items(doc, "devices")[device];
  const list = isObject(d) ? arr(d.interfaces) : [];
  const at = list.findIndex((f) => isObject(f) && f.id === iface);
  const f = list[at];
  if (!isObject(f)) return [];
  const segments = arr(f.segments);
  if (!segments.includes(segment)) return [];
  const rest = segments.filter((s) => s !== segment);
  const path = pointer("devices", device, "interfaces", at, "segments");
  return [rest.length > 0 ? { op: "set", pointer: path, value: rest } : { op: "remove", pointer: path }];
}

/** A new link between two endpoints. */
export function connect(doc: unknown, a: EndpointInput, b: EndpointInput, type: LinkType): DocOp[] {
  return [...declareInterfaces(doc, [a, b]), append(doc, "links", { type, endpoints: [a, b] })];
}

/** Replaces one end of a link, e.g. a "?" or "×" that turned out to be a device. */
export function reconnect(doc: unknown, link: number, end: 0 | 1, ep: EndpointInput): DocOp[] {
  return [...declareInterfaces(doc, [ep]), { op: "set", pointer: pointer("links", link, "endpoints", end), value: ep }];
}

/** Removes array items, highest index first so the earlier indices stay valid. */
function removeIndices(key: string, indices: Iterable<number>): DocOp[] {
  return [...new Set(indices)].sort((x, y) => y - x).map((i) => ({ op: "remove", pointer: pointer(key, i) }));
}

/** Indices of links with an endpoint on the given device or cloud. */
function linksTouching(doc: unknown, kind: "device" | "cloud", id: string): number[] {
  const out: number[] = [];
  items(doc, "links").forEach((link, i) => {
    const eps = isObject(link) ? arr(link.endpoints) : [];
    if (eps.some((ep) => isObject(ep) && ep[kind] === id && readEndpoint(ep).kind === kind)) out.push(i);
  });
  return out;
}

/**
 * Removes an item. Removing a device or a cloud also removes the links attached to it (their lines
 * would have nothing to attach to). Other references (an area of a device, a circuit of a link) are
 * left as they are; the checker reports them.
 */
export function removeItem(doc: unknown, collection: Collection, index: number): DocOp[] {
  const it = items(doc, collection)[index];
  const id = isObject(it) && typeof it.id === "string" ? it.id : undefined;
  const ops: DocOp[] = [];
  if (id !== undefined && (collection === "devices" || collection === "clouds")) {
    const sameId = items(doc, collection).filter((x) => isObject(x) && x.id === id).length;
    // With a duplicated id the links cannot be told apart; keep them.
    if (sameId === 1) ops.push(...removeIndices("links", linksTouching(doc, collection === "devices" ? "device" : "cloud", id)));
  }
  ops.push({ op: "remove", pointer: pointer(collection, index) });
  return ops;
}

export function removeLink(_doc: unknown, index: number): DocOp[] {
  return [{ op: "remove", pointer: pointer("links", index) }];
}

/**
 * Changes an id and the references to it:
 *
 * | collection | references |
 * |---|---|
 * | areas    | devices[].area, areas[].parent, segments[].areas[] |
 * | devices  | links[].endpoints[].device |
 * | clouds   | links[].endpoints[].cloud |
 * | circuits | links[].circuit |
 * | segments | devices[].interfaces[].segments[] |
 *
 * If the old id is shared by several items, the references are left alone (they cannot be told apart).
 */
export function renameId(doc: unknown, collection: Collection, index: number, newId: string): DocOp[] {
  const it = items(doc, collection)[index];
  const ops: DocOp[] = [{ op: "set", pointer: pointer(collection, index, "id"), value: newId }];
  const oldId = isObject(it) ? it.id : undefined;
  if (typeof oldId !== "string" || oldId === newId) return ops;
  if (items(doc, collection).filter((x) => isObject(x) && x.id === oldId).length !== 1) return ops;

  const set = (...path: (string | number)[]) => ops.push({ op: "set", pointer: pointer(...path), value: newId });
  switch (collection) {
    case "areas":
      items(doc, "devices").forEach((d, i) => {
        if (isObject(d) && d.area === oldId) set("devices", i, "area");
      });
      items(doc, "areas").forEach((a, i) => {
        if (isObject(a) && a.parent === oldId) set("areas", i, "parent");
      });
      items(doc, "segments").forEach((s, i) => {
        if (isObject(s)) arr(s.areas).forEach((x, j) => x === oldId && set("segments", i, "areas", j));
      });
      break;
    case "devices":
    case "clouds": {
      const field = collection === "devices" ? "device" : "cloud";
      items(doc, "links").forEach((l, i) => {
        if (isObject(l)) arr(l.endpoints).forEach((ep, j) => isObject(ep) && ep[field] === oldId && set("links", i, "endpoints", j, field));
      });
      break;
    }
    case "circuits":
      items(doc, "links").forEach((l, i) => {
        if (isObject(l) && l.circuit === oldId) set("links", i, "circuit");
      });
      break;
    case "segments":
      items(doc, "devices").forEach((d, i) => {
        if (!isObject(d)) return;
        arr(d.interfaces).forEach((f, j) => {
          if (isObject(f)) arr(f.segments).forEach((x, k) => x === oldId && set("devices", i, "interfaces", j, "segments", k));
        });
      });
      break;
  }
  return ops;
}

/**
 * Sets a property from the properties panel. An empty value removes the field rather than
 * writing an empty string or null; whether the field is required is the checker's call.
 */
export function setField(doc: unknown, path: (string | number)[], value: unknown): DocOp[] {
  const parent = path.slice(0, -1).reduce<unknown>(
    (node, t) => (Array.isArray(node) ? node[Number(t)] : isObject(node) ? node[String(t)] : undefined),
    doc,
  );
  const last = path[path.length - 1]!;
  const empty = value === undefined || value === "";
  if (empty) return isObject(parent) && String(last) in parent ? [{ op: "remove", pointer: pointer(...path) }] : [];
  return [{ op: "set", pointer: pointer(...path), value }];
}

/**
 * Changes an interface's id and the link endpoints that use it on that device. The endpoints are
 * only rewritten when the device id is unique (otherwise they cannot be told apart).
 */
export function renameInterface(doc: unknown, device: number, iface: number, newId: string): DocOp[] {
  const d = items(doc, "devices")[device];
  const f = isObject(d) ? arr(d.interfaces)[iface] : undefined;
  const ops: DocOp[] = [{ op: "set", pointer: pointer("devices", device, "interfaces", iface, "id"), value: newId }];
  const oldId = isObject(f) ? f.id : undefined;
  const id = isObject(d) ? d.id : undefined;
  if (typeof oldId !== "string" || oldId === newId || typeof id !== "string") return ops;
  if (items(doc, "devices").filter((x) => isObject(x) && x.id === id).length !== 1) return ops;
  items(doc, "links").forEach((l, i) => {
    if (!isObject(l)) return;
    arr(l.endpoints).forEach((ep, j) => {
      if (isObject(ep) && ep.device === id && ep.interface === oldId) {
        ops.push({ op: "set", pointer: pointer("links", i, "endpoints", j, "interface"), value: newId });
      }
    });
  });
  return ops;
}
