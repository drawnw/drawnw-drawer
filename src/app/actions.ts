// User actions on the diagram, turned into DocOps on the document store.
import { type Graph, type GraphNode, isPlaceholder, UNASSIGNED } from "@/diagram/graph";
import { type DropResult, dropNew, frameAt, frameNear, freezeHints, type Point } from "@/layout/drag";
import { NODE_REM, type Positions } from "@/layout/elk";
import { type LayoutHints, splitLooseHints, withLooseHints } from "@/layout/hints";
import { applyOps } from "@/model/docop";
import { nextInterface } from "@/model/ids";
import type { Placeholder } from "@/model/keys";
import { resolveKey } from "@/model/keys";
import {
  addCloud,
  addDevice,
  addArea,
  connect,
  type DeviceRole,
  type EndpointInput,
  reconnect,
  removeItem,
  removeLink,
} from "@/model/ops";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { T } from "./text";

export type Part =
  | { kind: "area" }
  | { kind: "device"; role: DeviceRole }
  | { kind: "cloud" }
  | { kind: "unknown" }
  | { kind: "none" };

const doc = () => useDocumentStore.getState().document;
const apply = (ops: Parameters<ReturnType<typeof useDocumentStore.getState>["apply"]>[0]) =>
  useDocumentStore.getState().apply(ops);

/**
 * Places a part. A device dropped on an area frame is in that area, and so is an area dropped
 * on one (its parent).
 */
export function placePart(part: Part, areaId: string | undefined): void {
  const ui = useUiStore.getState();
  switch (part.kind) {
    case "area": {
      const r = addArea(doc(), areaId);
      apply(r.ops);
      ui.select(`area:${r.id}`);
      break;
    }
    case "device": {
      const r = addDevice(doc(), part.role, areaId);
      apply(r.ops);
      ui.select(`device:${r.id}`);
      break;
    }
    case "cloud": {
      const r = addCloud(doc());
      apply(r.ops);
      ui.select(`cloud:${r.id}`);
      break;
    }
    case "unknown":
    case "none":
      ui.select(ui.addLoose(part.kind));
      break;
  }
}

/** The hints the layout uses: the document's, with those of the loose "?" / "×". */
export function currentHints(): LayoutHints {
  return withLooseHints(useDocumentStore.getState().layout, useUiStore.getState().looseHints);
}

/**
 * Applies a drop. The hints of the loose "?" / "×" and the area one is in stay in
 * the ui store (never saved); the rest goes to the document store (history, layout file).
 */
export function applyDrop(r: DropResult): void {
  const store = useDocumentStore.getState();
  const ui = useUiStore.getState();
  const { document: hints, loose } = splitLooseHints(r.hints);
  // A drop that changes nothing saved adds no step to the history.
  if (r.ops.length > 0 || JSON.stringify(hints) !== JSON.stringify(store.layout)) store.update(r.ops, hints);
  ui.setLooseHints(loose);
  if (r.loose) ui.setLooseArea(r.loose.key, r.loose.area);
}

/** How far outside a frame a part dropped from the parts list still goes into it, in rem. */
export const NEAR_REM = 2.5;

/** A part dropped from the parts list that is lined up where it is dropped: a device, "?" or "×". */
type Placed = Extract<Part, { kind: "device" | Placeholder }>;
const isPlaced = (part: Part): part is Placed => part.kind === "device" || part.kind === "unknown" || part.kind === "none";

/** The node a new part would be, under `key`; a device is in the frame `frame` (else unassigned). */
function newNode(part: Placed, key: string, frame: string | null, id?: string): GraphNode {
  if (part.kind !== "device") return { kind: part.kind, key, link: -1, end: -1 };
  return { kind: "device", key, index: -1, id, role: part.role, label: id ?? "", parent: frame ?? UNASSIGNED, ports: [], portLabels: {} };
}

const sizeOf = (part: Placed, rem: number) => {
  const r = NODE_REM[part.kind === "device" ? "device" : part.kind];
  return { width: r.width * rem, height: r.height * rem };
};

/**
 * What dropping `part` from the parts list at `at` (diagram coordinates) would do, for the drop
 * indicator while dragging: the frame it goes into, and for a device, "?" or "×" the
 * place in its rows.
 */
export function previewPart(part: Part, graph: Graph, positions: Positions, at: Point, rem: number): { frame: string | null; marker?: DropResult["marker"] } {
  if (!isPlaced(part)) return { frame: part.kind === "area" ? frameAt(graph, positions, at) : null };
  const frame = frameNear(graph, positions, at, NEAR_REM * rem);
  const r = dropNew(doc(), graph, positions, currentHints(), newNode(part, "new:part", frame), sizeOf(part, rem), at, NEAR_REM * rem);
  return { frame: r?.marker.frame ?? null, marker: r?.marker };
}

/**
 * Drops `part` from the parts list at `at` (diagram coordinates). A device, "?" or "×" goes into
 * the frame at (or just outside, within NEAR_REM) the point, at the place in its rows, as if it
 * were moved there; an area into the area at the point. Returns the new key.
 */
export function dropPart(part: Part, graph: Graph, positions: Positions, at: Point, rem: number): string | null {
  if (!isPlaced(part)) {
    const frame = frameAt(graph, positions, at);
    placePart(part, frame !== null ? graph.areas.find((a) => a.key === frame)?.id : undefined);
    return useUiStore.getState().selected;
  }
  const ui = useUiStore.getState();
  const near = NEAR_REM * rem;
  if (part.kind !== "device") {
    const key = ui.addLoose(part.kind);
    const r = dropNew(doc(), graph, positions, currentHints(), newNode(part, key, null), sizeOf(part, rem), at, near);
    if (r) applyDrop(r);
    ui.select(key);
    return key;
  }
  const frame = frameNear(graph, positions, at, near);
  const area = frame !== null && frame !== UNASSIGNED ? graph.areas.find((a) => a.key === frame)?.id : undefined;
  const added = addDevice(doc(), part.role, area);
  const key = `device:${added.id}`;
  // Adding the device and putting it in its place are one step in the history.
  const r = dropNew(applyOps(doc(), added.ops), graph, positions, currentHints(), newNode(part, key, frame, added.id), sizeOf(part, rem), at, near);
  const { document: hints, loose } = splitLooseHints(r?.hints ?? currentHints());
  useDocumentStore.getState().update([...added.ops, ...(r?.ops ?? [])], hints);
  ui.setLooseHints(loose);
  ui.select(key);
  return key;
}

/** An end of a line: device ends get their interface id when the link is made. */
type End = { device: string } | Exclude<EndpointInput, { device: string }>;

/** The end a node stands for, or null if nothing can refer to it (e.g. a device without an id). */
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
function named(ends: End[]): EndpointInput[] {
  const taken = new Map<string, string[]>();
  return ends.map((e) => {
    if (!("device" in e)) return e;
    const ids = taken.get(e.device) ?? [];
    const id = nextInterface(doc(), e.device, ids);
    taken.set(e.device, [...ids, id]);
    return { device: e.device, interface: id };
  });
}

/**
 * A line drawn from one node to another. It is made at once; device ends get
 * provisional interface ids, to be changed in the properties panel.
 * - from a "?" or "×" on a link to a device or cloud: that end of the link is replaced
 * - otherwise a new link; a "?" or "×" that already has a link gets a new one (a new endpoint)
 */
/**
 * Applies a change that is not a drag: with `positions` (the diagram as drawn), everything stays
 * where it is (only a drag moves things), in the same step of the history.
 */
function applyInPlace(ops: Parameters<typeof apply>[0], graph: Graph, positions: Positions | undefined): void {
  if (!positions || positions.size === 0) return apply(ops);
  const { document: hints, loose } = splitLooseHints(freezeHints(graph, positions, currentHints()));
  useDocumentStore.getState().update(ops, hints);
  useUiStore.getState().setLooseHints(loose);
}

/**
 * Draws a line from one node to another. With `positions`, nothing moves: the line
 * is added to the diagram as it is.
 */
export function drawLine(graph: Graph, sourceKey: string, targetKey: string, positions?: Positions): void {
  const ui = useUiStore.getState();
  const source = graph.nodes.find((n) => n.key === sourceKey);
  const target = graph.nodes.find((n) => n.key === targetKey);
  if (!source || !target) return;
  const a = endOf(source);
  const b = endOf(target);
  if (!a || !b) {
    ui.setNotice(T.cannotConnect);
    return;
  }
  if (isPlaceholder(source) && source.link >= 0 && !isPlaceholder(target)) {
    applyInPlace(reconnect(doc(), source.link, source.end as 0 | 1, named([b])[0]!), graph, positions);
    return;
  }
  const [x, y] = named([a, b]) as [EndpointInput, EndpointInput];
  applyInPlace(connect(doc(), x, y, ui.linkType), graph, positions);
  ui.removeLoose([source, target].filter((n) => isPlaceholder(n) && n.link < 0).map((n) => n.key));
}

/** Deletes the selected element. Deleting a "?" or "×" deletes its link. With `positions`, the rest stays where it is. */
export function deleteSelected(graph: Graph, positions?: Positions): void {
  const ui = useUiStore.getState();
  const key = ui.selected;
  if (key === null) return;
  const node = graph.nodes.find((n) => n.key === key);
  if (isPlaceholder(node) || node?.kind === "missing") {
    if (node.link < 0) ui.removeLoose([key]);
    else applyInPlace(removeLink(doc(), node.link), graph, positions);
  } else {
    const at = resolveKey(doc(), key);
    if (!at) return;
    applyInPlace(at.collection === "links" ? removeLink(doc(), at.index) : removeItem(doc(), at.collection, at.index), graph, positions);
  }
  ui.select(null);
}
