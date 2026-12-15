// User actions on the diagram, turned into DocOps on the document store.
import type { Graph, GraphNode } from "@/diagram/graph";
import { nextInterface } from "@/model/ids";
import { resolveKey } from "@/model/keys";
import {
  addCloud,
  addDevice,
  addSite,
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

export type Part = { kind: "site" } | { kind: "device"; role: DeviceRole } | { kind: "cloud" } | { kind: "unknown" };

const doc = () => useDocumentStore.getState().document;
const apply = (ops: Parameters<ReturnType<typeof useDocumentStore.getState>["apply"]>[0]) =>
  useDocumentStore.getState().apply(ops);

/** Places a part; a device dropped on a site frame belongs to that site. */
export function placePart(part: Part, siteId: string | undefined): void {
  const ui = useUiStore.getState();
  switch (part.kind) {
    case "site": {
      const r = addSite(doc());
      apply(r.ops);
      ui.select(`site:${r.id}`);
      break;
    }
    case "device": {
      const r = addDevice(doc(), part.role, siteId);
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
      ui.select(ui.addLooseUnknown());
      break;
  }
}

/** An end of a line: device ends get their interface name when the link is made. */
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
    case "missing":
      return null;
  }
}

/** Gives device ends provisional interface names (if-1, if-2, …), distinct on each device. */
function named(ends: End[]): EndpointInput[] {
  const taken = new Map<string, string[]>();
  return ends.map((e) => {
    if (!("device" in e)) return e;
    const names = taken.get(e.device) ?? [];
    const name = nextInterface(doc(), e.device, names);
    taken.set(e.device, [...names, name]);
    return { device: e.device, interface: name };
  });
}

/**
 * A line drawn from one node to another. It is made at once; device ends get
 * provisional interface names, to be renamed in the properties panel.
 * - from a "?" on a link to a device or cloud: that end of the link is replaced
 * - otherwise a new link; a "?" that already has a link gets a new "?" (a new unknown endpoint)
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
  if (source.kind === "unknown" && source.link >= 0 && target.kind !== "unknown") {
    apply(reconnect(doc(), source.link, source.end as 0 | 1, named([b])[0]!));
    return;
  }
  const [x, y] = named([a, b]) as [EndpointInput, EndpointInput];
  apply(connect(doc(), x, y, ui.linkType));
  ui.removeLooseUnknowns([source, target].filter((n) => n.kind === "unknown" && n.link < 0).map((n) => n.key));
}

/** Deletes the selected element. Deleting a "?" deletes its link. */
export function deleteSelected(graph: Graph): void {
  const ui = useUiStore.getState();
  const key = ui.selected;
  if (key === null) return;
  const node = graph.nodes.find((n) => n.key === key);
  if (node?.kind === "unknown" || node?.kind === "missing") {
    if (node.link < 0) ui.removeLooseUnknowns([key]);
    else apply(removeLink(doc(), node.link));
  } else {
    const at = resolveKey(doc(), key);
    if (!at) return;
    apply(at.collection === "links" ? removeLink(doc(), at.index) : removeItem(doc(), at.collection, at.index));
  }
  ui.select(null);
}
