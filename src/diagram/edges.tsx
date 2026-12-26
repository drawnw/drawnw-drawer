// Links: cable = solid, wireless = dashed, carrier = thick.
import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getSmoothStepPath, getStraightPath, Position } from "@xyflow/react";
import { type FlowEdge, STRAIGHT_PX } from "./flow";

const STYLE: Record<string, React.CSSProperties> = {
  cable: { strokeWidth: 2 },
  wireless: { strokeWidth: 2, strokeDasharray: "6 4" },
  carrier: { strokeWidth: 5 },
};

/** The px of 1rem: corners and lanes are sized in rem, like the nodes. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

const isVertical = (p: Position) => p === Position.Top || p === Position.Bottom;

/**
 * Lines run vertically and horizontally, with rounded corners. Ends nearly in line are joined
 * straight (no small step); lines sharing a stretch pass at different heights (their lanes).
 */
function linkPath(p: Pick<EdgeProps<FlowEdge>, "sourceX" | "sourceY" | "targetX" | "targetY" | "sourcePosition" | "targetPosition" | "data">) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition } = p;
  const inLine =
    (isVertical(sourcePosition) && isVertical(targetPosition) && Math.abs(sourceX - targetX) < STRAIGHT_PX) ||
    (!isVertical(sourcePosition) && !isVertical(targetPosition) && Math.abs(sourceY - targetY) < STRAIGHT_PX);
  if (inLine) return nearlyInLine(sourceX, sourceY, targetX, targetY, isVertical(sourcePosition), remPx());
  const rem = remPx();
  const lane = p.data?.lane;
  // Lanes 0.75rem apart (rows are spaced for them), closer when the rows are near.
  const gap = lane ? Math.min(p.data?.lanePx ?? 0.75 * rem, Math.abs(targetY - sourceY) / (lane.of + 1)) : 0;
  const centerY = lane ? (sourceY + targetY) / 2 + lane.offset * gap : undefined;
  return getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 0.5 * rem, centerY });
}

/**
 * Ends nearly in line: straight along the line, with a gentle S halfway to make up the small step
 * (corners would not fit in it). Returns the path and the middle, as the React Flow helpers do.
 */
function nearlyInLine(sx: number, sy: number, tx: number, ty: number, vertical: boolean, rem: number): [string, number, number] {
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;
  if (vertical ? sx === tx : sy === ty) return getStraightPath({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty }).slice(0, 3) as [string, number, number];
  // The S takes 1.5rem along the line, or what there is.
  if (vertical) {
    const h = Math.min(1.5 * rem, Math.abs(ty - sy)) / 2;
    const d = Math.sign(ty - sy) || 1;
    return [`M ${sx},${sy} L ${sx},${my - d * h} C ${sx},${my} ${tx},${my} ${tx},${my + d * h} L ${tx},${ty}`, mx, my];
  }
  const w = Math.min(1.5 * rem, Math.abs(tx - sx)) / 2;
  const d = Math.sign(tx - sx) || 1;
  return [`M ${sx},${sy} L ${mx - d * w},${sy} C ${mx},${sy} ${mx},${ty} ${mx + d * w},${ty} L ${tx},${ty}`, mx, my];
}

/**
 * A line from an interface to a bus (kind bus): straight up or down from the port to the bus's line,
 * with the interface's host addresses beside it, by the bus. From a port beside the bus, straight
 * to it.
 */
export function Tap(props: EdgeProps<FlowEdge>) {
  const { sourceX, sourceY, targetX, targetY, sourcePosition, data, selected } = props;
  const busY = data?.busY ?? targetY;
  // From the device's other edge when the bus is behind the device: just right of the port's x, so
  // it is not taken for the line of a port on that edge.
  const fromY = data?.fromY ?? sourceY;
  const x = data?.fromY !== undefined ? sourceX + 0.375 * remPx() : sourceX;
  const path = isVertical(sourcePosition) ? `M ${x},${fromY} L ${x},${busY}` : getStraightPath({ sourceX, sourceY, targetX, targetY })[0];
  const on = selected || data?.focus === "on";
  const stroke = data?.severity ? `var(--diag-${data.severity})` : on ? "var(--ring)" : "var(--edge)";
  const style: React.CSSProperties = { strokeWidth: on ? 3 : 2, stroke, ...(data?.focus === "off" ? { opacity: 0.25 } : {}) };
  const above = fromY < busY;
  return (
    <>
      <BaseEdge path={path} style={style} />
      {data?.addresses && isVertical(sourcePosition) && (
        <EdgeLabelRenderer>
          {/* Right of the line, just off the bus: above it for a device above, below for one below. */}
          <div
            className="nodrag nopan pointer-events-none absolute whitespace-nowrap text-[0.625rem] leading-3 text-muted-foreground"
            style={{ transform: `translate(${x + 4}px, ${above ? busY - 6 : busY + 6}px) translateY(${above ? "-100%" : "0"})` }}
            data-testid="tap-addresses"
          >
            {data.addresses.map((a) => (
              <div key={a}>{a}</div>
            ))}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export function Link(props: EdgeProps<FlowEdge>) {
  const { data, selected } = props;
  const [path, labelX, labelY] = linkPath(props);
  const style = (data?.linkType !== undefined && STYLE[data.linkType]) || { strokeWidth: 2, strokeDasharray: "2 3" };
  const on = selected || data?.focus === "on";
  const stroke = data?.severity ? `var(--diag-${data.severity})` : on ? "var(--ring)" : "var(--edge)";
  // The lines of the picked-out node stand out; the others step back.
  const focus: React.CSSProperties = on ? { strokeWidth: (Number(style.strokeWidth) || 2) + 1 } : data?.focus === "off" ? { opacity: 0.25 } : {};
  return (
    <>
      <BaseEdge path={path} style={{ ...style, stroke, ...focus }} />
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
