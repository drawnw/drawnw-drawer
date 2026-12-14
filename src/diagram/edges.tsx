// Links: cable = solid, wireless = dashed, carrier = thick.
import { BaseEdge, type EdgeProps, getStraightPath } from "@xyflow/react";
import type { FlowEdge } from "./flow";

const STYLE: Record<string, React.CSSProperties> = {
  cable: { strokeWidth: 2 },
  wireless: { strokeWidth: 2, strokeDasharray: "6 4" },
  carrier: { strokeWidth: 5 },
};

export function Link({ sourceX, sourceY, targetX, targetY, data, selected }: EdgeProps<FlowEdge>) {
  const [path] = getStraightPath({ sourceX, sourceY, targetX, targetY });
  const style = (data?.linkType !== undefined && STYLE[data.linkType]) || { strokeWidth: 2, strokeDasharray: "2 3" };
  const stroke = data?.severity ? `var(--diag-${data.severity})` : selected ? "var(--ring)" : "var(--edge)";
  return <BaseEdge path={path} style={{ ...style, stroke }} />;
}
