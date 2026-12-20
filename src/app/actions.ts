// User actions on the diagram, turned into DocOps on the document store.
import { type Graph, type GraphNode, isPlaceholder } from "@/diagram/graph";
import { type DropResult, dropNode, type Point } from "@/layout/drag";
import { NODE_REM, type Positions } from "@/layout/elk";
import { type LayoutHints, splitLooseHints, withLooseHints } from "@/layout/hints";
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

/**
 * A "?" / "×" dropped from the parts list at `at` (diagram coordinates): it goes where a moved
 * one dropped there would, in the frame at the point and at the place in its rows.
 */
export function dropLoose(kind: Placeholder, graph: Graph, positions: Positions, at: Point, rem: number): void {
  const ui = useUiStore.getState();
  const key = ui.addLoose(kind);
  const node: GraphNode = { kind, key, link: -1, end: -1 };
  const { width, height } = NODE_REM[kind];
  const box = { x: at.x - (width * rem) / 2, y: at.y - (height * rem) / 2, width: width * rem, height: height * rem };
  const r = dropNode(doc(), { ...graph, nodes: [...graph.nodes, node] }, new Map(positions).set(key, box), currentHints(), key, at);
  if (r) applyDrop(r);
  ui.select(key);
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
export function drawLine(graph: Graph, sourceKey: string, targetKey: string): void {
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
    apply(reconnect(doc(), source.link, source.end as 0 | 1, named([b])[0]!));
    return;
  }
  const [x, y] = named([a, b]) as [EndpointInput, EndpointInput];
  apply(connect(doc(), x, y, ui.linkType));
  ui.removeLoose([source, target].filter((n) => isPlaceholder(n) && n.link < 0).map((n) => n.key));
}

/** Deletes the selected element. Deleting a "?" or "×" deletes its link. */
export function deleteSelected(graph: Graph): void {
  const ui = useUiStore.getState();
  const key = ui.selected;
  if (key === null) return;
  const node = graph.nodes.find((n) => n.key === key);
  if (isPlaceholder(node) || node?.kind === "missing") {
    if (node.link < 0) ui.removeLoose([key]);
    else apply(removeLink(doc(), node.link));
  } else {
    const at = resolveKey(doc(), key);
    if (!at) return;
    apply(at.collection === "links" ? removeLink(doc(), at.index) : removeItem(doc(), at.collection, at.index));
  }
  ui.select(null);
}
