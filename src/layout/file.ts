// <name>.drawnw-layout.json. Reading is lenient: anything that is not a usable
// hint is ignored, and keys that match nothing in the YAML are simply never looked up.
import { isObject } from "@/model/draft";
import type { LayoutHints, NodeHint } from "./hints";

export const LAYOUT_VERSION = "0.2";
export const LAYOUT_SUFFIX = ".drawnw-layout.json";

const isIndex = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

export function readLayoutFile(text: string): LayoutHints {
  const json: unknown = JSON.parse(text);
  if (!isObject(json)) throw new Error("not a layout file");
  // Files written for drawnw 0.1 (layout "0.1") had `sites`; their hints are not carried over.
  const areas = Array.isArray(json.areas) ? json.areas.filter((s): s is string => typeof s === "string") : [];
  const nodes: Record<string, NodeHint> = {};
  if (isObject(json.nodes)) {
    for (const [key, v] of Object.entries(json.nodes)) {
      if (!isObject(v)) continue;
      const hint: NodeHint = {};
      if (isIndex(v.order)) hint.order = v.order;
      if (isIndex(v.layer)) hint.layer = v.layer;
      if (hint.order !== undefined || hint.layer !== undefined) nodes[key] = hint;
    }
  }
  return { areas, nodes };
}

export function writeLayoutFile(hints: LayoutHints): string {
  return JSON.stringify({ drawnwLayout: LAYOUT_VERSION, areas: hints.areas, nodes: hints.nodes }, null, 2) + "\n";
}
