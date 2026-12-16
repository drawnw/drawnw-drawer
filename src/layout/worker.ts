// Layout worker: runs elkjs off the main thread.
import ELK from "elkjs/lib/elk.bundled.js";
import type { Graph } from "@/diagram/graph";
import { type Metrics, positionsOf, toElk } from "./elk";
import type { LayoutHints } from "./hints";

export interface LayoutRequest {
  id: number;
  graph: Graph;
  hints: LayoutHints;
  metrics: Metrics;
}

export type LayoutResponse =
  | { id: number; ok: true; positions: [string, { x: number; y: number; width: number; height: number }][] }
  | { id: number; ok: false; error: string };

const elk = new ELK();

self.onmessage = async (e: MessageEvent<LayoutRequest>) => {
  const { id, graph, hints, metrics } = e.data;
  let res: LayoutResponse;
  try {
    res = { id, ok: true, positions: [...positionsOf(await elk.layout(toElk(graph, hints, metrics)))] };
  } catch (err) {
    res = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(res);
};
