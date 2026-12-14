// The segment region layer: only segments checked in the legend are drawn.
import { ViewportPortal } from "@xyflow/react";
import { useMemo } from "react";
import type { Box, Positions } from "@/layout/elk";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import type { Graph } from "./graph";
import { regionAround } from "./hull";
import { segmentColor, segmentIds, segmentMembers } from "./segments";

function absoluteBox(graph: Graph, positions: Positions, key: string): Box | undefined {
  const b = positions.get(key);
  const node = graph.nodes.find((n) => n.key === key);
  const parent = node && node.kind !== "cloud" ? node.parent : undefined;
  const f = parent !== undefined ? positions.get(parent) : undefined;
  return b && f ? { ...b, x: b.x + f.x, y: b.y + f.y } : b;
}

export function SegmentRegions({ graph, positions }: { graph: Graph; positions: Positions }) {
  const doc = useDocumentStore((s) => s.document);
  const visible = useUiStore((s) => s.visibleSegments);
  const regions = useMemo(() => {
    const segs = segmentIds(doc).filter((s) => s.id !== undefined && visible.includes(s.id));
    // Each further region is drawn a little wider, so regions around the same device nest.
    return segs.flatMap((s, nth) => {
      const boxes = segmentMembers(doc, graph, s.id!).flatMap((k) => {
        const b = absoluteBox(graph, positions, k);
        return b ? [b] : [];
      });
      if (boxes.length === 0) return [];
      const pts = regionAround(boxes, 10 + nth * 8);
      return [{ id: s.id!, color: segmentColor(s.index), d: `M${pts.map((p) => `${p.x},${p.y}`).join("L")}Z` }];
    });
  }, [doc, visible, graph, positions]);
  if (regions.length === 0) return null;
  return (
    <ViewportPortal>
      <svg className="pointer-events-none absolute overflow-visible" style={{ left: 0, top: 0, width: 1, height: 1 }}>
        {regions.map((r) => (
          <path
            key={r.id}
            d={r.d}
            data-testid={`segment-region-${r.id}`}
            fill={r.color}
            fillOpacity={0.12}
            stroke={r.color}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ))}
      </svg>
    </ViewportPortal>
  );
}
