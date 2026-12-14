// User actions on the diagram, turned into DocOps on the document store.
import type { Graph, GraphNode } from "@/diagram/graph";
import { isObject, items } from "@/model/draft";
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
import { type PendingEnd, type PendingLink, useUiStore } from "@/store/ui";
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

function declaredInterfaces(deviceId: string): string[] {
  const d = items(doc(), "devices").find((x) => isObject(x) && x.id === deviceId);
  const fromDecl = isObject(d) && Array.isArray(d.interfaces) ? d.interfaces : [];
  const names = fromDecl.map((f) => (isObject(f) && typeof f.name === "string" ? f.name : "")).filter(Boolean);
  // Names used by links but not declared are candidates too.
  for (const l of items(doc(), "links")) {
    if (!isObject(l) || !Array.isArray(l.endpoints)) continue;
    for (const ep of l.endpoints) {
      if (isObject(ep) && ep.device === deviceId && typeof ep.interface === "string" && !names.includes(ep.interface)) {
        names.push(ep.interface);
      }
    }
  }
  return names;
}

/** The end a node stands for, or null if nothing can refer to it (e.g. a device without an id). */
function endOf(node: GraphNode): PendingEnd | null {
  switch (node.kind) {
    case "device":
      return node.id !== undefined ? { device: node.id, known: declaredInterfaces(node.id) } : null;
    case "cloud":
      return node.id !== undefined ? { cloud: node.id } : null;
    case "unknown":
      return { unknown: true };
    case "missing":
      return null;
  }
}

/**
 * A line drawn from one node to another:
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
  const consumes = [source, target].filter((n) => n.kind === "unknown" && n.link < 0).map((n) => n.key);
  let pending: PendingLink;
  if (source.kind === "unknown" && source.link >= 0 && target.kind !== "unknown") {
    pending = { ends: [b], reconnect: { link: source.link, end: source.end as 0 | 1 }, consumes: [] };
  } else {
    pending = { ends: [a, b], consumes };
  }
  if (pending.ends.some((e) => "device" in e)) ui.setPendingLink(pending);
  else finishLine(pending, []);
}

/** Makes the link once the interface names are known (in the order of the device ends). */
export function finishLine(pending: PendingLink, interfaceNames: string[]): void {
  const ui = useUiStore.getState();
  let i = 0;
  const toInput = (e: PendingEnd): EndpointInput => ("device" in e ? { device: e.device, interface: interfaceNames[i++]! } : e);
  if (pending.reconnect) {
    apply(reconnect(doc(), pending.reconnect.link, pending.reconnect.end, toInput(pending.ends[0]!)));
  } else {
    const [a, b] = pending.ends.map(toInput) as [EndpointInput, EndpointInput];
    if (!a || !b) return;
    apply(connect(doc(), a, b, ui.linkType));
  }
  ui.removeLooseUnknowns(pending.consumes);
  ui.setPendingLink(null);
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
