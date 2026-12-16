// Which side of its device each port will be on, known before the layout: a device
// is measured with its port names on these sides, and laid out at that size. Deciding the sides
// from the layout instead would change the sizes, and so the layout, again.
import type { Graph } from "@/diagram/graph";
import type { Side } from "@/diagram/flow";
import { layers } from "./elk";
import type { LayoutHints } from "./hints";
import { distances, downward } from "./orient";

/** Sides by `<node key>#<port>`. */
export function predictSides(graph: Graph, hints: LayoutHints): Map<string, Side> {
  const dist = distances(graph);
  const layerOf = layers(graph, hints);
  const parent = new Map(graph.nodes.map((n) => [n.key, n.kind === "cloud" ? undefined : n.parent]));
  const out = new Map<string, Side>();
  const set = (node: string, port: string | undefined, side: Side) => {
    if (port !== undefined) out.set(`${node}#${port}`, side);
  };
  for (const e of graph.edges) {
    const la = layerOf.get(e.source);
    const sameRow = la !== undefined && la === layerOf.get(e.target) && parent.get(e.source) === parent.get(e.target);
    if (sameRow) {
      // Dragged side by side: joined on the sides facing each other.
      const right = (hints.nodes[e.target]?.order ?? 0) > (hints.nodes[e.source]?.order ?? 0);
      set(e.source, e.sourcePort, right ? "right" : "left");
      set(e.target, e.targetPort, right ? "left" : "right");
      continue;
    }
    // ELK puts the upper end of an edge above the other (orient.ts).
    const [upper] = downward(e.source, e.target, dist, (k) => layerOf.get(k));
    const sourceUp = upper === e.source;
    set(e.source, e.sourcePort, sourceUp ? "bottom" : "top");
    set(e.target, e.targetPort, sourceUp ? "top" : "bottom");
  }
  return out;
}
