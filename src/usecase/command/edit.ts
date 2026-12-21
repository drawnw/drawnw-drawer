// Changes to the facts from the diagram: lines, deletions, ids. Only a drag moves
// things: before lines change, the frames arranged automatically in every view get
// the cells they have now, in the same step.
import type { Key } from "@/shared/board";
import type { Graph, GraphNode } from "@/shared/drawing";
import type { Grid } from "@/shared/grid";
import type { View } from "@/shared/view";
import { isPlaceholder } from "@/kinds/diagram/graph";
import type { Elk } from "@/layout/frames";
import type { DocOp } from "@/model/docop";
import type { Collection } from "@/model/draft";
import { nextInterface } from "@/model/ids";
import { resolveKey } from "@/model/keys";
import { connect, type EndpointInput, type LinkType, reconnect, removeItem, removeLink, renameId, renameInterface } from "@/model/ops";
import { looseOf, useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { planOf, remoteElk } from "../scene";
import { renameCells, withCells } from "./cells";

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

/** Applies `ops` to the facts with nothing moving in any view: one step. */
async function inPlace(elk: Elk, ops: readonly DocOp[]): Promise<void> {
  const { facts, views } = useWorkspace.getState();
  const grids = await frozen(elk, facts, views);
  const session = useSession.getState();
  for (const [view, grid] of grids) {
    for (const [key, cell] of Object.entries(grid)) if (key.startsWith("loose:")) session.placeLoose(view, key, looseOf(session, view).areas[key], cell);
  }
  useWorkspace.getState().change(ops, (vs) => vs.map((v) => withCells(v, grids.get(v.id) ?? {})));
}

/**
 * A change to the facts from the panels (a name, a role, a circuit, …): one step. Such changes do
 * not touch lines, so the views are left as they are.
 */
export function changeFacts(ops: readonly DocOp[]): void {
  if (ops.length > 0) useWorkspace.getState().change(ops);
}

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
export async function drawLine(elk: Elk, view: string, graph: Graph, from: Key, to: Key, type: LinkType): Promise<boolean> {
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
export async function deleteShown(graph: Graph, key: Key): Promise<void> {
  const view = useSession.getState().activeView;
  if (view !== null) await deleteElement(remoteElk, view, graph, key);
}

/** Deletes an element. Deleting a "?" / "×" deletes its link; a loose one just goes. */
export async function deleteElement(elk: Elk, view: string, graph: Graph, key: Key): Promise<void> {
  const facts = useWorkspace.getState().facts;
  const node = graph.nodes.find((n) => n.key === key);
  if (isPlaceholder(node) || node?.kind === "missing") {
    if (node.link < 0) useSession.getState().removeLoose(view, [key]);
    else await inPlace(elk, removeLink(facts, node.link));
    return;
  }
  const at = resolveKey(facts, key);
  if (!at) return;
  await inPlace(elk, at.collection === "links" ? removeLink(facts, at.index) : removeItem(facts, at.collection, at.index));
}

const KIND: Partial<Record<Collection, string>> = { areas: "area", devices: "device", clouds: "cloud" };

/**
 * Changes an element's id: its references in the facts, and its cells in every view
 * open. A "?" / "×" at one of a device's interfaces is named by the device: its cells follow too.
 */
export function renameElement(collection: Collection, index: number, newId: string): void {
  const { facts } = useWorkspace.getState();
  const ops = renameId(facts, collection, index, newId);
  const kind = KIND[collection];
  const it = (facts as Record<string, unknown[]>)[collection]?.[index] as { id?: unknown } | undefined;
  const oldId = typeof it?.id === "string" ? it.id : undefined;
  const unique = oldId !== undefined && ((facts as Record<string, unknown[]>)[collection] ?? []).filter((x) => (x as { id?: unknown })?.id === oldId).length === 1;
  if (!kind || oldId === undefined || oldId === newId || !unique) return useWorkspace.getState().change(ops);
  const rename = (key: Key) => {
    if (key === `${kind}:${oldId}`) return `${kind}:${newId}`;
    for (const end of ["unknown", "none"]) if (kind === "device" && key.startsWith(`${end}:${oldId}/`)) return `${end}:${newId}/${key.slice(end.length + oldId.length + 2)}`;
    return key;
  };
  useWorkspace.getState().change(ops, (vs) => vs.map((v) => renameCells(v, rename)));
}

/** Changes an interface's id: the links' ends, and the cells of the "?" / "×" at it. */
export function renameIface(device: number, index: number, newId: string): void {
  const { facts } = useWorkspace.getState();
  const ops = renameInterface(facts, device, index, newId);
  const d = (facts as { devices?: { id?: unknown; interfaces?: { id?: unknown }[] }[] }).devices?.[device];
  const dev = typeof d?.id === "string" ? d.id : undefined;
  const old = d?.interfaces?.[index]?.id;
  if (dev === undefined || typeof old !== "string" || old === newId) return useWorkspace.getState().change(ops);
  const rename = (key: Key) => {
    for (const end of ["unknown", "none"]) if (key === `${end}:${dev}/${old}`) return `${end}:${dev}/${newId}`;
    return key;
  };
  useWorkspace.getState().change(ops, (vs) => vs.map((v) => renameCells(v, rename)));
}
