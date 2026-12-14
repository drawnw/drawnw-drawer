// The segment legend: check a segment to draw its region.
import { Panel } from "@xyflow/react";
import { useMemo } from "react";
import { segmentColor, segmentIds } from "@/diagram/segments";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";

export function Legend() {
  const doc = useDocumentStore((s) => s.document);
  const segments = useMemo(() => segmentIds(doc), [doc]);
  const visible = useUiStore((s) => s.visibleSegments);
  const toggle = useUiStore((s) => s.toggleSegment);
  if (segments.length === 0) return null;
  return (
    <Panel position="bottom-right" className="max-h-64 overflow-y-auto rounded-md border bg-background/95 p-2 text-sm shadow-sm">
      <div className="pb-1 text-xs font-semibold text-muted-foreground">セグメント</div>
      {segments.map((s) => (
        <label key={s.index} className="flex items-center gap-2 py-0.5">
          <input
            type="checkbox"
            disabled={s.id === undefined}
            checked={s.id !== undefined && visible.includes(s.id)}
            onChange={() => s.id !== undefined && toggle(s.id)}
            data-testid={`legend-${s.id ?? s.index}`}
          />
          <span className="inline-block size-3 rounded-sm" style={{ background: segmentColor(s.index) }} />
          {s.label}
        </label>
      ))}
    </Panel>
  );
}
