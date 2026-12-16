// Links: cable = solid, wireless = dashed, carrier = thick.
import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getStraightPath } from "@xyflow/react";
import type { FlowEdge } from "./flow";

const STYLE: Record<string, React.CSSProperties> = {
  cable: { strokeWidth: 2 },
  wireless: { strokeWidth: 2, strokeDasharray: "6 4" },
  carrier: { strokeWidth: 5 },
};

export function Link({ sourceX, sourceY, targetX, targetY, data, selected }: EdgeProps<FlowEdge>) {
  const [path, labelX, labelY] = getStraightPath({ sourceX, sourceY, targetX, targetY });
  const style = (data?.linkType !== undefined && STYLE[data.linkType]) || { strokeWidth: 2, strokeDasharray: "2 3" };
  const stroke = data?.severity ? `var(--diag-${data.severity})` : selected ? "var(--ring)" : "var(--edge)";
  return (
    <>
      <BaseEdge path={path} style={{ ...style, stroke }} />
      {data?.label !== undefined && (
        <EdgeLabelRenderer>
          {/* The cable's label, at the middle of the line. It does not take clicks, so the line stays selectable. */}
          <div
            className="nodrag nopan pointer-events-none absolute rounded-sm border bg-background px-1 text-[0.625rem] leading-4 text-muted-foreground"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            data-testid="link-label"
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
