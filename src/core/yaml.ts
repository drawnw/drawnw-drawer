// JSON value → YAML text.
//
// `parse` returns objects with their keys sorted, so the conventional order of drawnw files
// (spec docs/reference.md) is restored here. Keys the schema does not know come after, as they are.
import { Document, isMap, isScalar, isSeq, type Node, type Pair, YAMLMap, YAMLSeq } from "yaml";

type Shape = { order: string[]; children?: Record<string, Shape | { items: Shape; flow?: boolean }> };

const ENDPOINT: Shape = { order: ["device", "interface", "cloud", "unknown", "none"] };
const INTERFACE: Shape = {
  order: ["id", "name", "ipv4", "ipv6", "lag", "mgmt", "segments", "description"],
  children: { segments: { items: { order: [] }, flow: true } },
};
const ROOT: Shape = {
  order: ["drawnw", "network", "areas", "devices", "clouds", "circuits", "links", "segments"],
  children: {
    network: { order: ["id", "name", "description"] },
    areas: { items: { order: ["id", "name", "parent", "location", "description"] } },
    devices: {
      items: {
        order: ["id", "name", "area", "role", "platform", "redundancy_group", "interfaces", "description"],
        children: { interfaces: { items: INTERFACE } },
      },
    },
    clouds: { items: { order: ["id", "name", "kind", "description"] } },
    circuits: {
      items: { order: ["id", "provider", "service", "circuit_id", "bandwidth", "status", "description"] },
    },
    links: {
      items: {
        order: ["type", "endpoints", "circuit", "label", "speed", "media", "description"],
        children: { endpoints: { items: ENDPOINT } },
      },
    },
    segments: {
      items: {
        order: ["id", "areas", "name", "vlan", "ipv4", "ipv6", "description"],
        children: { areas: { items: { order: [] }, flow: true } },
      },
    },
  },
};

function keyOf(pair: Pair): string {
  return isScalar(pair.key) ? String(pair.key.value) : "";
}

function shapeMap(map: YAMLMap, shape: Shape) {
  const rank = (p: Pair) => {
    const i = shape.order.indexOf(keyOf(p));
    return i < 0 ? shape.order.length : i;
  };
  // Array.prototype.sort is stable: unknown keys keep their order.
  map.items.sort((a, b) => rank(a as Pair) - rank(b as Pair));
  for (const pair of map.items as Pair[]) {
    const child = shape.children?.[keyOf(pair)];
    if (child) shapeNode(pair.value as Node, child);
  }
}

function shapeNode(node: Node | null, shape: Shape | { items: Shape; flow?: boolean }) {
  if ("items" in shape) {
    if (!isSeq(node)) return;
    if (shape.flow) node.flow = true;
    for (const item of (node as YAMLSeq).items) {
      if (isMap(item)) {
        // Endpoints are written inline: `- { device: r1, interface: ge0 }`
        if (shape.items === ENDPOINT) item.flow = true;
        shapeMap(item, shape.items);
      }
    }
  } else if (isMap(node)) {
    shapeMap(node, shape);
  }
}

export function toYaml(value: unknown): string {
  const doc = new Document(value, { version: "1.2" });
  if (isMap(doc.contents)) {
    shapeMap(doc.contents, ROOT);
    // A blank line before each top-level collection, as in the spec's examples.
    for (const pair of doc.contents.items as Pair[]) {
      if (isSeq(pair.value) && isScalar(pair.key)) pair.key.spaceBefore = true;
      // The version is quoted, as in the spec's examples (`0.2.1` alone is a string too, `0.2` is not).
      if (keyOf(pair) === "drawnw" && isScalar(pair.value) && typeof pair.value.value === "string") pair.value.type = "QUOTE_DOUBLE";
    }
  }
  return doc.toString({ lineWidth: 0, flowCollectionPadding: true });
}
