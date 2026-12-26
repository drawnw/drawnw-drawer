// React Flow node components for each kind of diagram node.
import { Handle, type NodeProps, Position, useUpdateNodeInternals } from "@xyflow/react";
import { useEffect } from "react";
import { T } from "@/app/text";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/store/ui";
import type { AreaNode, CloudNode, DeviceNode, MissingNode, NoneNode, SegmentNode, UnknownNode } from "./flow";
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

export function AreaFrame({ data, selected }: NodeProps<AreaNode>) {
  return (
    <div
      className={cn(
        "h-full w-full rounded-xl border-2 bg-[var(--area-fill)]",
        data.unassigned ? "border-dashed border-[var(--area-stroke-muted)]" : "border-[var(--area-stroke)]",
        selected && "ring-2 ring-ring",
      )}
    >
      <div className="px-3 pt-2 text-sm font-semibold text-[var(--node-text)]">
        {data.unassigned ? T.unassignedArea : data.label}
      </div>
    </div>
  );
}

/**
 * The device body and its port names. Shared with the size probe (SizeProbe.tsx), which measures
 * a device before the layout; so everything here is sized by the text (rem / em), not set.
 */
export function DeviceBody({ role, label, area }: { role?: string; label: string; area?: string }) {
  return (
    <>
      <DeviceIcon role={role} />
      <div className="whitespace-nowrap text-xs text-[var(--node-text)]">{label}</div>
      {/* Kind bus: its area, as areas are not frames there. */}
      {area !== undefined && (
        <div className="-mt-1 whitespace-nowrap text-[0.625rem] leading-none text-muted-foreground" data-testid="device-area">
          {area}
        </div>
      )}
    </>
  );
}

/** Classes of the body: at least the size every device has, with room above and below for the grips. */
export const BODY_CLASS = "flex min-h-[5.25rem] min-w-[6rem] flex-col items-center justify-center gap-1 px-2";

/** Where a port sits on its name: on the side of the name facing the node. Beside it, under the name. */
const PORT_AT: Record<Side, React.CSSProperties> = {
  top: { left: "50%", top: "100%" },
  bottom: { left: "50%", top: "0" },
  left: { left: "100%", top: "100%" },
  right: { left: "0", top: "100%" },
};

/**
 * Padding of a name: apart from its neighbours, and off the node on the side it is on. Each takes
 * at least 2.5rem along the top and bottom (1.5rem beside), so that a device with many lines is
 * wider (taller) and its lines leave it apart from each other.
 */
const NAME_CLASS: Record<Side, string> = {
  top: "min-w-[2.5rem] text-center px-[0.375em] pb-[0.25em]",
  bottom: "min-w-[2.5rem] text-center px-[0.375em] pt-[0.25em]",
  left: "min-h-[1.5rem] pr-[0.375em] pt-[0.375em] pb-[0.25em]",
  right: "min-h-[1.5rem] pl-[0.375em] pt-[0.375em] pb-[0.25em]",
};

/**
 * The names along one side, each with its port (none in the size probe). `name` is the interface
 * id, `label` the text shown.
 */
export function PortNames({
  side,
  ports,
  port,
}: {
  side: Side;
  ports: { name: string; label: string }[];
  port?: (name: string) => React.ReactNode;
}) {
  return ports.map(({ name, label }) => (
    <div key={name} className={cn("port-label relative whitespace-nowrap text-[0.625rem] leading-none text-muted-foreground", NAME_CLASS[side])}>
      {label}
      {port?.(name)}
    </div>
  ));
}

/** Rows above and below the node, columns beside it; spread evenly along the side. */
const SIDE_CLASS: Record<Side, string> = {
  top: "bottom-full inset-x-0 flex justify-evenly",
  bottom: "top-full inset-x-0 flex justify-evenly",
  left: "right-full inset-y-0 flex flex-col items-end justify-evenly",
  right: "left-full inset-y-0 flex flex-col items-start justify-evenly",
};

export function Device({ id, data, selected }: NodeProps<DeviceNode>) {
  useHandles(id, data.ports.map((p) => `${p.side}:${p.name}`).join(","));
  const severity = new Map(data.ports.map((p) => [p.name, p.severity]));
  return (
    <div className={cn("relative h-full w-full rounded-lg", selected && "ring-2 ring-ring")}>
      <div className={cn("absolute inset-0", BODY_CLASS)}>
        <DeviceBody role={data.role} label={data.label} area={data.area} />
      </div>
      {SIDES.map((side) => {
        const ports = data.ports.filter((p) => p.side === side);
        if (ports.length === 0) return null;
        return (
          <div key={side} className={cn("pointer-events-none absolute", SIDE_CLASS[side])}>
            <PortNames
              side={side}
              ports={ports}
              port={(name) => (
                <Port
                  id={portHandle(name)}
                  side={side}
                  severity={severity.get(name)}
                  style={{ ...PORT_AT[side], right: "auto", bottom: "auto", transform: "translate(-50%, -50%)" }}
                />
              )}
            />
          </div>
        );
      })}
      <Grip />
    </div>
  );
}

/**
 * The head of a bus: its name, then its VLAN and networks. Shared with the size probe, which
 * measures it: the bus's own size is that of its head, and its line is stretched after it.
 */
export function BusHead({ label, detail }: { label: string; detail: string[] }) {
  return (
    <div className="flex items-baseline gap-2 whitespace-nowrap pr-2 text-xs text-[var(--node-text)]">
      <span className="font-semibold">{label}</span>
      {detail.map((d) => (
        <span key={d} className="text-[0.625rem] text-muted-foreground">
          {d}
        </span>
      ))}
    </div>
  );
}

/** A bus: its head, then its line, in the middle of its height (lines to it end there, flow.ts busY). */
export const BUS_CLASS = "flex h-8 items-center";

export function Segment({ id, data, selected }: NodeProps<SegmentNode>) {
  useHandles(id, "");
  return (
    <div className={cn("relative h-full w-full rounded-sm", BUS_CLASS, selected && "ring-2 ring-ring")} data-testid={`bus-${id}`}>
      <BusHead label={data.label} detail={data.detail} />
      <div className="h-1 min-w-4 flex-1 rounded-full bg-[var(--edge)]" />
      <SideHandles />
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

/** A "?" or "×": an end that stands for no device. */
function Placeholder({ id, mark, title, loose, selected }: { id: string; mark: string; title: string; loose?: boolean; selected: boolean }) {
  useHandles(id, "");
  return (
    <div
      title={loose ? T.loosePlaceholder(mark) : title}
      className={cn(
        "flex h-full w-full items-center justify-center rounded-full border-2 border-dashed border-[var(--node-stroke)] bg-[var(--node-fill)] text-lg font-bold text-[var(--node-text)]",
        loose && "opacity-50",
        selected && "ring-2 ring-ring",
      )}
    >
      {mark}
      <SideHandles />
      <Grip />
    </div>
  );
}

export function Unknown({ id, data, selected }: NodeProps<UnknownNode>) {
  return <Placeholder id={id} mark="?" title={T.unknownEndpoint} loose={data.loose} selected={selected} />;
}

export function None({ id, data, selected }: NodeProps<NoneNode>) {
  return <Placeholder id={id} mark="×" title={T.noneEndpoint} loose={data.loose} selected={selected} />;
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
