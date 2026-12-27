// Changes to the facts from the diagram: lines, deletions, ids. Only a drag moves
// things: before lines change, the frames arranged automatically in every view get
// the cells they have now, in the same step.
import type { Key } from "@/shared/board";
import { type Graph, type GraphNode, TAP } from "@/shared/drawing";
import type { Grid } from "@/shared/grid";
import type { View } from "@/shared/view";
import { isPlaceholder } from "@/kinds/diagram/graph";
import type { Elk } from "@/layout/frames";
import type { DocOp } from "@/model/docop";
import { type Collection, isObject, items } from "@/model/draft";
import { nextInterface } from "@/model/ids";
import { resolveKey } from "@/model/keys";
import { addSegment, connect, type EndpointInput, joinSegment, leaveSegment, type LinkType, reconnect, removeItem, removeLink, renameId, renameInterface } from "@/model/ops";
import { ipv4Host, ipv6Host } from "@/kinds/bus/address";
import { looseOf, useSession } from "@/store/session";
import type { Tapping } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { planOf, remoteElk } from "../scene";
import { renameCells, withCells } from "./cells";
import { commit, serial } from "./commit";
import { dropFromShow, renameInShow } from "./show";

/**
 * The cells of the frames arranged automatically in every view, as they are now: written before a
 * change that would arrange them again. Views not shown are planned at fixed sizes;
 * rows and orders do not depend on sizes.
 */
async function frozen(elk: Elk, facts: unknown, views: readonly View[]): Promise<Map<string, Grid>> {
  const session = useSession.getState();
  const out = new Map<string, Grid>();
  for (const view of views) {
    const plan = await planOf(elk, facts, view, looseOf(session, view.id));
    const grid: Grid = {};
    for (const i of plan.board.items) if (plan.auto.includes(i.frame) && plan.grid[i.key]) grid[i.key] = plan.grid[i.key]!;
    out.set(view.id, grid);
  }
  return out;
}

/** Applies `ops` to the facts with nothing moving in any view (each view also changed by `also`): one step. */
async function inPlace(elk: Elk, ops: readonly DocOp[], also: (view: View) => View = (v) => v): Promise<void> {
  const { facts, views } = useWorkspace.getState();
  const grids = await frozen(elk, facts, views);
  const session = useSession.getState();
  for (const [view, grid] of grids) {
    for (const [key, cell] of Object.entries(grid)) if (key.startsWith("loose:")) session.placeLoose(view, key, looseOf(session, view).areas[key], cell);
  }
  await commit(ops, (vs) => vs.map((v) => also(withCells(v, grids.get(v.id) ?? {}))));
}

/**
 * A change to the facts from the panels (a name, a role, a circuit, …): one step. Such changes do
 * not touch lines, so the views are left as they are.
 */
export const changeFacts = serial(async (ops: readonly DocOp[]): Promise<void> => {
  if (ops.length > 0) await commit(ops);
});

/** An end of a line: device ends get their interface id when the link is made. */
type End = { device: string } | Exclude<EndpointInput, { device: string }>;

function endOf(node: GraphNode): End | null {
  switch (node.kind) {
    case "device":
      return node.id !== undefined ? { device: node.id } : null;
    case "cloud":
      return node.id !== undefined ? { cloud: node.id } : null;
    case "unknown":
      return { unknown: true };
    case "none":
      return { none: true };
    case "missing":
    case "segment":
      return null;
  }
}

/** Gives device ends provisional interface ids (if-1, if-2, …), distinct on each device. */
function named(facts: unknown, ends: End[]): EndpointInput[] {
  const taken = new Map<string, string[]>();
  return ends.map((e) => {
    if (!("device" in e)) return e;
    const ids = taken.get(e.device) ?? [];
    const id = nextInterface(facts, e.device, ids);
    taken.set(e.device, [...ids, id]);
    return { device: e.device, interface: id };
  });
}

/**
 * A line from one node to another in view `view`. Device ends get provisional
 * interface ids. From a "?" / "×" with a link to a device or cloud, that end is replaced; else a new
 * link. Returns false when an end cannot be referred to (e.g. a device without an id).
 */
export const drawLine = serial(drawLineNow);

async function drawLineNow(elk: Elk, view: string, graph: Graph, from: Key, to: Key, type: LinkType): Promise<boolean> {
  const facts = useWorkspace.getState().facts;
  const source = graph.nodes.find((n) => n.key === from);
  const target = graph.nodes.find((n) => n.key === to);
  if (!source || !target) return false;
  const a = endOf(source);
  const b = endOf(target);
  if (!a || !b) return false;
  if (isPlaceholder(source) && source.link >= 0 && !isPlaceholder(target)) {
    await inPlace(elk, reconnect(facts, source.link, source.end as 0 | 1, named(facts, [b])[0]!));
    return true;
  }
  const [x, y] = named(facts, [a, b]) as [EndpointInput, EndpointInput];
  // The loose "?" / "×" joined is no longer loose: it becomes the link's end.
  useSession.getState().removeLoose(view, [source, target].filter((n) => isPlaceholder(n) && n.link < 0).map((n) => n.key));
  await inPlace(elk, connect(facts, x, y, type));
  return true;
}

/** Deletes the element `key` in the view shown (the Delete key, the panel's button). */
export const deleteShown = serial(async (graph: Graph, key: Key): Promise<void> => {
  const view = useSession.getState().activeView;
  if (view !== null) await deleteElementNow(remoteElk, view, graph, key);
});

/**
 * Deletes an element. Deleting a "?" / "×" deletes its link; a loose one just goes. Deleting a line
 * to a bus (kind bus) takes its interface out of the segment.
 */
export const deleteElement = serial(deleteElementNow);

async function deleteElementNow(elk: Elk, view: string, graph: Graph, key: Key): Promise<void> {
  const facts = useWorkspace.getState().facts;
  const tap = graph.edges.find((e) => e.key === key && e.type === TAP);
  if (tap) {
    const device = graph.nodes.find((n) => n.key === tap.source);
    const segment = graph.nodes.find((n) => n.key === tap.target);
    if (device?.kind !== "device" || segment?.kind !== "segment" || segment.id === undefined || tap.sourcePort === undefined) return;
    await inPlace(elk, leaveSegment(facts, device.index, tap.sourcePort, segment.id));
    return;
  }
  const node = graph.nodes.find((n) => n.key === key);
  if (isPlaceholder(node) || node?.kind === "missing") {
    if (node.link < 0) useSession.getState().removeLoose(view, [key]);
    else await inPlace(elk, removeLink(facts, node.link));
    return;
  }
  const at = resolveKey(facts, key);
  if (!at) return;
  if (at.collection === "links") return inPlace(elk, removeLink(facts, at.index));
  await inPlace(elk, removeItem(facts, at.collection, at.index), dropped(facts, at.collection, at.index));
}

/** An element's id, if no other element of its collection has it (else references cannot be told apart). */
function uniqueId(facts: unknown, collection: Collection, index: number): string | undefined {
  const all = items(facts, collection);
  const it = all[index];
  const id = isObject(it) && typeof it.id === "string" ? it.id : undefined;
  return id !== undefined && all.filter((x) => isObject(x) && x.id === id).length === 1 ? id : undefined;
}

/** What deleting an element does to a view: its id leaves the view's `show`. */
function dropped(facts: unknown, collection: Collection, index: number): (view: View) => View {
  const id = uniqueId(facts, collection, index);
  return id === undefined ? (v) => v : (v) => dropFromShow(v, collection, id);
}

/** The networks of segment `index` in the facts. */
function networksOf(facts: unknown, index: number): { ipv4?: string; ipv6?: string } {
  const s = items(facts, "segments")[index];
  const out: { ipv4?: string; ipv6?: string } = {};
  for (const k of ["ipv4", "ipv6"] as const) if (isObject(s) && typeof s[k] === "string") out[k] = s[k];
  return out;
}

/** Whether `address` is in one of `networks` (spec §4 bus B-4): a line to the bus is drawn for it. */
export function inNetworks(address: string, networks: { ipv4?: string; ipv6?: string }): boolean {
  return ipv4Host(address, networks.ipv4) !== undefined || ipv6Host(address, networks.ipv6) !== undefined;
}

/**
 * What a line from `device` to `segment` can take (kind bus): the device's interfaces not drawn to the
 * bus yet (not in the segment, or without an address in its networks) with their addresses, a new
 * interface id to offer, and the segment's networks. Undefined when a line cannot be drawn between
 * the two (not a device and a bus, or one without an id).
 */
export function tapChoices(graph: Graph, from: Key, to: Key): Tapping | undefined {
  const a = graph.nodes.find((n) => n.key === from);
  const b = graph.nodes.find((n) => n.key === to);
  const [device, segment] = a?.kind === "segment" ? [b, a] : [a, b];
  if (device?.kind !== "device" || segment?.kind !== "segment" || device.id === undefined || segment.id === undefined) return undefined;
  const facts = useWorkspace.getState().facts;
  const networks = networksOf(facts, segment.index);
  const d = items(facts, "devices")[device.index];
  const interfaces: Tapping["interfaces"] = [];
  for (const f of isObject(d) && Array.isArray(d.interfaces) ? d.interfaces : []) {
    if (!isObject(f) || typeof f.id !== "string" || interfaces.some((x) => x.id === f.id)) continue;
    const address = { ...(typeof f.ipv4 === "string" ? { ipv4: f.ipv4 } : {}), ...(typeof f.ipv6 === "string" ? { ipv6: f.ipv6 } : {}) };
    const joined = Array.isArray(f.segments) && f.segments.includes(segment.id);
    const drawn = joined && [address.ipv4, address.ipv6].some((x) => x !== undefined && inNetworks(x, networks));
    if (!drawn) interfaces.push({ id: f.id, ...address });
  }
  return { device: device.key, segment: segment.key, interfaces, fresh: nextInterface(facts, device.id), networks };
}

/**
 * A line from a device to a bus (kind bus): puts `iface` (declared if new) in the segment and gives it
 * `address` (`ipv6` if it has a `:`, else `ipv4`; none if empty). Nothing moves. Returns whether the
 * line is drawn now (the address is in the segment's networks), or false if nothing could be done.
 */
export const drawTap = serial(drawTapNow);

async function drawTapNow(elk: Elk, graph: Graph, device: Key, iface: string, segment: Key, address = ""): Promise<boolean> {
  const d = graph.nodes.find((n) => n.key === device);
  const s = graph.nodes.find((n) => n.key === segment);
  if (d?.kind !== "device" || s?.kind !== "segment" || s.id === undefined || iface === "") return false;
  const facts = useWorkspace.getState().facts;
  const fields: Record<string, string> = address === "" ? {} : { [address.includes(":") ? "ipv6" : "ipv4"]: address };
  const ops = joinSegment(facts, d.index, iface, s.id, fields);
  if (ops.length > 0) await inPlace(elk, ops);
  return address !== "" && inNetworks(address, networksOf(facts, s.index));
}

/**
 * A new segment (from the panels), in `areas`: it is added to what every bus view draws (not to the
 * regions of diagram views). Returns its id.
 */
export const newSegment = serial(async (areas: string[]): Promise<string> => {
  const added = addSegment(useWorkspace.getState().facts, areas);
  await commit(added.ops, (vs) =>
    vs.map((v) => (v.kind === "bus" ? { ...v, show: { ...v.show, segments: [...(v.show.segments ?? []), added.id] } } : v)),
  );
  return added.id;
});

/** Deletes an element from the panels (a segment, a circuit): the facts, and its id in every view's `show`. */
export const deleteItem = serial(async (collection: Collection, index: number): Promise<void> => {
  const { facts } = useWorkspace.getState();
  const also = dropped(facts, collection, index);
  await commit(removeItem(facts, collection, index), (vs) => vs.map(also));
});

const KIND: Partial<Record<Collection, string>> = { areas: "area", devices: "device", clouds: "cloud", segments: "segment" };

/**
 * Changes an element's id: its references in the facts, and in every view open its cells and the
 * ids in its `show`. A "?" / "×" at one of a device's interfaces is named by the device: its cells
 * follow too.
 */
export const renameElement = serial(async (collection: Collection, index: number, newId: string): Promise<void> => {
  const { facts } = useWorkspace.getState();
  const ops = renameId(facts, collection, index, newId);
  const oldId = uniqueId(facts, collection, index);
  if (oldId === undefined || oldId === newId) return void (await commit(ops));
  const kind = KIND[collection];
  const rename = (key: Key) => {
    if (key === `${kind}:${oldId}`) return `${kind}:${newId}`;
    for (const end of ["unknown", "none"]) if (kind === "device" && key.startsWith(`${end}:${oldId}/`)) return `${end}:${newId}/${key.slice(end.length + oldId.length + 2)}`;
    return key;
  };
  const view = (v: View) => renameInShow(kind === undefined ? v : renameCells(v, rename), collection, oldId, newId);
  await commit(ops, (vs) => vs.map(view));
});

/** Changes an interface's id: the links' ends, and the cells of the "?" / "×" at it. */
export const renameIface = serial(async (device: number, index: number, newId: string): Promise<void> => {
  const { facts } = useWorkspace.getState();
  const ops = renameInterface(facts, device, index, newId);
  const d = (facts as { devices?: { id?: unknown; interfaces?: { id?: unknown }[] }[] }).devices?.[device];
  const dev = typeof d?.id === "string" ? d.id : undefined;
  const old = d?.interfaces?.[index]?.id;
  if (dev === undefined || typeof old !== "string" || old === newId) return void (await commit(ops));
  const rename = (key: Key) => {
    for (const end of ["unknown", "none"]) if (key === `${end}:${dev}/${old}`) return `${end}:${dev}/${newId}`;
    return key;
  };
  await commit(ops, (vs) => vs.map((v) => renameCells(v, rename)));
});
