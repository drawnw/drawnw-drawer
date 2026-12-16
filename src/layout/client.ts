// Calls the layout worker.
import type { Graph } from "@/diagram/graph";
import type { Metrics, Positions } from "./elk";
import type { LayoutHints } from "./hints";
import type { LayoutRequest, LayoutResponse } from "./worker";

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve(p: Positions): void; reject(e: Error): void }>();

export function layoutGraph(graph: Graph, hints: LayoutHints, metrics: Metrics): Promise<Positions> {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<LayoutResponse>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.ok) p.resolve(new Map(e.data.positions));
      else p.reject(new Error(e.data.error));
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ id, graph, hints, metrics } satisfies LayoutRequest);
  });
}
