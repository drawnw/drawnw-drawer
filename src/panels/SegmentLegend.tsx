// The segment legend: checking a segment draws its region in the view shown, by
// writing it in the view's `show.segments` (spec S-5). Read only when viewing.
import { Panel } from "@xyflow/react";
import { useMemo } from "react";
import { T } from "@/app/text";
import { segmentColor, segmentIds } from "@/diagram/segments";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { editView } from "@/usecase/command/views";
import { toggledSegment } from "./show";

export function SegmentList({ editing }: { editing: boolean }) {
  const facts = useWorkspace((s) => s.facts);
  const active = useSession((s) => s.activeView);
  const view = useWorkspace((s) => s.views.find((v) => v.id === active));
  const segments = useMemo(() => segmentIds(facts), [facts]);
  if (segments.length === 0 || !view) return null;
  const shown = view.show.segments ?? [];
  return (
    <div data-testid="segment-legend">
      <div className="pb-1 text-xs font-semibold text-muted-foreground">{T.segments}</div>
      {segments.map((s) => (
        <label key={s.index} className="flex items-center gap-2 py-0.5">
          <input
            type="checkbox"
            disabled={!editing || s.id === undefined}
            checked={s.id !== undefined && shown.includes(s.id)}
            onChange={() => s.id !== undefined && editView(view.id, { show: toggledSegment(view.show, s.id) })}
            data-testid={`legend-${s.id ?? s.index}`}
          />
          <span className="inline-block size-3 rounded-sm" style={{ background: segmentColor(s.index) }} />
          {s.label}
        </label>
      ))}
    </div>
  );
}

export function SegmentLegend({ editing }: { editing: boolean }) {
  return (
    <Panel position="bottom-right" className="max-h-64 overflow-y-auto rounded-md border bg-background/95 p-2 text-sm shadow-sm">
      <SegmentList editing={editing} />
    </Panel>
  );
}
