// The segment region layer: the segments the view draws (its show.segments).
import { ViewportPortal } from "@xyflow/react";
import { useMemo } from "react";
import type { Scene } from "@/shared/scene";
import { regionAround } from "./hull";
import { segmentColor, segmentIds, segmentMembers } from "./segments";

export function SegmentRegions({ facts, scene, segments }: { facts: unknown; scene: Scene; segments: readonly string[] }) {
  const regions = useMemo(() => {
    const segs = segmentIds(facts).filter((s) => s.id !== undefined && segments.includes(s.id));
    // Each further region is drawn a little wider, so regions around the same device nest.
    return segs.flatMap((s, nth) => {
      const boxes = segmentMembers(facts, scene.graph, s.id!).flatMap((k) => {
        const b = scene.items.has(k) ? scene.coords[k] : undefined;
        return b ? [b] : [];
      });
      if (boxes.length === 0) return [];
      const pts = regionAround(boxes, 10 + nth * 8);
      return [{ id: s.id!, color: segmentColor(s.index), d: `M${pts.map((p) => `${p.x},${p.y}`).join("L")}Z` }];
    });
  }, [facts, segments, scene]);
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
