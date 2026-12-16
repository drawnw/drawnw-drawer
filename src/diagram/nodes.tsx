// React Flow node components for each kind of diagram node.
import { Handle, type NodeProps, Position, useUpdateNodeInternals } from "@xyflow/react";
import { useEffect } from "react";
import { T } from "@/app/text";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/ui";
import type { CloudNode, DeviceNode, MissingNode, SiteNode, UnknownNode } from "./flow";
import { GRIP, portHandle, type Side, sideHandle } from "./flow";
import { CloudShape, DeviceIcon } from "./icons";

const POSITION: Record<Side, Position> = { top: Position.Top, bottom: Position.Bottom, left: Position.Left, right: Position.Right };
const SIDES = ["top", "bottom", "left", "right"] as const;

/** A source and a target handle on the same spot, so a link can start or end there. */
function Port({
  id,
  side,
  style,
  hidden,
  severity,
}: {
  id: string;
  side: Side;
  style?: React.CSSProperties;
  hidden?: boolean;
  severity?: string;
}) {
  const className = cn("port", hidden && "port-hidden", severity && `port-${severity}`);
  return (
    <>
      <Handle id={id} type="source" position={POSITION[side]} style={style} className={className} />
      <Handle id={id} type="target" position={POSITION[side]} style={style} className={className} />
    </>
  );
}

const GRIP_SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left] as const;

/**
 * The grips to draw a line from (edit mode), one on each side. The line ends wherever it is dropped
 * on a node; which grip it started from does not matter.
 */
function Grip() {
  const editing = useUiStore((s) => s.mode === "edit");
  if (!editing) return null;
  return GRIP_SIDES.map((side) => (
    <Handle key={side} id={`${GRIP}-${side}`} type="source" position={side} className={`grip grip-${side}`} title={T.gripTitle} />
  ));
}

/**
 * React Flow only knows the handles it has measured: a handle added after that (a new port, the
 * grip on entering edit mode) cannot be connected from or attached to until the node is measured
 * again. This measures it whenever its handles change.
 */
function useHandles(id: string, handles: string) {
  const update = useUpdateNodeInternals();
  const editing = useUiStore((s) => s.mode === "edit");
  useEffect(() => update(id), [update, id, handles, editing]);
}

function SideHandles() {
  return (
    <>
      {SIDES.map((side) => (
        <Port key={side} id={sideHandle(side)} side={side} hidden />
      ))}
    </>
  );
}

export function SiteFrame({ data, selected }: NodeProps<SiteNode>) {
  return (
    <div
      className={cn(
        "h-full w-full rounded-xl border-2 bg-[var(--site-fill)]",
        data.unassigned ? "border-dashed border-[var(--site-stroke-muted)]" : "border-[var(--site-stroke)]",
        selected && "ring-2 ring-ring",
      )}
    >
      <div className="px-3 pt-2 text-sm font-semibold text-[var(--node-text)]">
        {data.unassigned ? T.unassignedSite : data.label}
      </div>
    </div>
  );
}

/** Where the i-th of n ports goes along its side. */
function along(side: Side, i: number, n: number): React.CSSProperties {
  const at = `${((i + 1) / (n + 1)) * 100}%`;
  return side === "top" || side === "bottom" ? { left: at } : { top: at };
}

/** Port names sit outside the node; beside it, just above the line. */
const LABEL_CLASS: Record<Side, string> = {
  top: "-top-4 -translate-x-1/2",
  bottom: "-bottom-4 -translate-x-1/2",
  // Clear of the grip in the middle of the side.
  left: "right-full mr-1 -mt-2 -translate-y-full",
  right: "left-full ml-1 -mt-2 -translate-y-full",
};

export function Device({ id, data, selected }: NodeProps<DeviceNode>) {
  useHandles(id, data.ports.map((p) => `${p.side}:${p.name}`).join(","));
  const bySide = (side: Side) => data.ports.filter((p) => p.side === side);
  return (
    <div className={cn("flex h-full w-full flex-col items-center justify-center gap-1 rounded-lg", selected && "ring-2 ring-ring")}>
      <DeviceIcon role={data.role} />
      <div className="max-w-full truncate px-1 text-xs text-[var(--node-text)]">{data.label}</div>
      {SIDES.map((side) =>
        bySide(side).map((p, i, all) => (
          <Port key={p.name} id={portHandle(p.name)} side={side} severity={p.severity} style={along(side, i, all.length)} />
        )),
      )}
      {SIDES.map((side) =>
        bySide(side).map((p, i, all) => (
          <span
            key={`label-${p.name}`}
            className={cn("port-label pointer-events-none absolute text-[10px] leading-3 whitespace-nowrap text-muted-foreground", LABEL_CLASS[side])}
            style={along(side, i, all.length)}
          >
            {p.name}
          </span>
        )),
      )}
      <Grip />
    </div>
  );
}

export function Cloud({ id, data, selected }: NodeProps<CloudNode>) {
  useHandles(id, "");
  return (
    <div className={cn("relative flex h-full w-full items-center justify-center rounded-lg", selected && "ring-2 ring-ring")}>
      <CloudShape />
      <span className="relative max-w-[80%] truncate pt-2 text-xs font-medium text-[var(--node-text)]">{data.label}</span>
      <SideHandles />
      <Grip />
    </div>
  );
}

export function Unknown({ id, data, selected }: NodeProps<UnknownNode>) {
  useHandles(id, "");
  return (
    <div
      title={data.loose ? T.looseUnknown : T.unknownEndpoint}
      className={cn(
        "flex h-full w-full items-center justify-center rounded-full border-2 border-dashed border-[var(--node-stroke)] bg-[var(--node-fill)] text-lg font-bold text-[var(--node-text)]",
        data.loose && "opacity-50",
        selected && "ring-2 ring-ring",
      )}
    >
      ?
      <SideHandles />
      <Grip />
    </div>
  );
}

export function Missing({ data }: NodeProps<MissingNode>) {
  return (
    <div
      title={T.missingRef(data.ref)}
      className="flex h-full w-full items-center justify-center rounded-full border-2 border-dashed border-destructive text-lg font-bold text-destructive"
    >
      !
      <SideHandles />
    </div>
  );
}
