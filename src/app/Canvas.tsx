// The diagram canvas: drop parts, draw lines, select, delete.
import {
  Background,
  Controls,
  type FinalConnectionState,
  type Node,
  type NodeChangeset,
  ReactFlow,
  useReactFlow,
  ViewportPortal,
  type XYPosition,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Graph } from "@/diagram/graph";
import { edgeTypes, nodeTypes } from "@/diagram/types";
import { type FlowEdge, type FlowNode, focusOf } from "@/diagram/flow";
import { openFiles } from "@/io/open";
import { type DropResult, dropNode } from "@/layout/drag";
import { absoluteBox, type Box, type Positions } from "@/layout/elk";
import { SegmentRegions } from "@/diagram/SegmentRegions";
import { Legend } from "@/panels/Legend";
import { useDocumentStore } from "@/store/document";
import { draggedPart, readPart } from "@/panels/partList";
import { useUiStore } from "@/store/ui";
import { cn } from "@/lib/utils";
import { applyDrop, currentHints, deleteSelected, drawLine, dropPart, NEAR_REM, previewPart } from "./actions";
import { T } from "./text";

/** Where the pointer is on the screen. */
function clientPoint(event: MouseEvent | TouchEvent): { x: number; y: number } {
  const touch = "changedTouches" in event ? event.changedTouches[0] : undefined;
  return touch ? { x: touch.clientX, y: touch.clientY } : { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY };
}

/** The node under the pointer, if any (lines end wherever they are dropped on a node). */
function nodeAt(event: MouseEvent | TouchEvent): string | null {
  const { x, y } = clientPoint(event);
  for (const el of document.elementsFromPoint(x, y)) {
    const node = el.closest<HTMLElement>(".react-flow__node");
    // Area frames are not line ends.
    if (node && !node.classList.contains("react-flow__node-area")) return node.dataset.id ?? null;
  }
  return null;
}

const FIT = { maxZoom: 1, padding: 0.15 };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** Nodes that can be dragged: devices, clouds and area frames. */
const DRAGGABLE = new Set(["device", "cloud", "area"]);

/** Whether a node can be dragged: also a loose "?" / "×", lined up like a device. */
function draggable(n: FlowNode): boolean {
  if (n.type === "area") return !n.data.unassigned;
  if (n.type === "unknown" || n.type === "none") return n.data.loose === true;
  return DRAGGABLE.has(n.type ?? "");
}

/** The px of 1rem: the root font size, as the browser is set. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

export function Canvas({ nodes, edges, graph, positions }: { nodes: FlowNode[]; edges: FlowEdge[]; graph: Graph; positions: Positions }) {
  const { screenToFlowPosition, fitView, getInternalNode, getViewport, setCenter } = useReactFlow();
  const editing = useUiStore((s) => s.mode === "edit");
  const select = useUiStore((s) => s.select);
  const fitRequest = useUiStore((s) => s.fitRequest);

  // Fit the view when asked (and on the first nodes), once those nodes are rendered.
  const fitted = useRef(-1);
  useEffect(() => {
    if (nodes.length === 0 || fitted.current === fitRequest) return;
    fitted.current = fitRequest;
    requestAnimationFrame(() => void fitView(FIT));
  }, [nodes, fitRequest, fitView]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!editing || isTyping(e.target)) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected(graph, positions);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, graph, positions]);

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const from = state.fromNode?.id;
      const to = nodeAt(event);
      if (from && to) drawLine(graph, from, to, positions);
    },
    [graph, positions],
  );

  // While dragging, the dragged node follows the pointer; the drop changes hints (and maybe the area).
  const [drag, setDrag] = useState<{ id: string; position: XYPosition } | null>(null);
  const [marker, setMarker] = useState<DropResult["marker"] | null>(null);
  const [into, setInto] = useState<Box | null>(null);
  // The nodes are rebuilt from the document on every change. React Flow forgets a node's measured
  // size and handles when it is given a new object without `measured`, and then cannot start a line
  // from it until its size changes; so the measurements are kept here and passed back.
  const [measured, setMeasured] = useState<ReadonlyMap<string, { width: number; height: number }>>(new Map());
  // The node under the mouse, else the selected node or line, is picked out with what it is joined to.
  const [hovered, setHovered] = useState<string | null>(null);
  const selectedKey = useUiStore((s) => s.selected);
  const focus = useMemo(() => focusOf(edges, drag ? null : (hovered ?? selectedKey)), [edges, drag, hovered, selectedKey]);
  const shown = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        measured: measured.get(n.id),
        draggable: editing && draggable(n),
        ...(focus?.nodes.has(n.id) ? { className: cn(n.className, "linked") } : {}),
        // Area frames step back too, so their blue border is not taken for a link.
        ...(focus && n.type === "area" ? { className: cn(n.className, "dimmed") } : {}),
        ...(drag?.id === n.id ? { position: drag.position } : {}),
      })) as FlowNode[],
    [nodes, drag, editing, measured, focus],
  );
  const shownEdges = useMemo(
    () => (focus ? edges.map((e) => ({ ...e, data: { ...e.data, focus: focus.lines.has(e.id) ? ("on" as const) : ("off" as const) } })) : edges),
    [edges, focus],
  );
  const dropOf = (event: MouseEvent | TouchEvent, n: Node): DropResult | null => {
    const abs = getInternalNode(n.id)?.internals.positionAbsolute;
    if (!abs) return null;
    const point = { x: abs.x + (n.width ?? 0) / 2, y: abs.y + (n.height ?? 0) / 2 };
    // Area frames are compared by their left edge, not their centre (they can be wide).
    const at = n.type === "area" ? { x: abs.x, y: point.y } : point;
    // An area frame goes into the frame under the pointer.
    return dropNode(
      useDocumentStore.getState().document,
      graph,
      positions,
      currentHints(),
      n.id,
      at,
      screenToFlowPosition(clientPoint(event)),
      NEAR_REM * remPx(),
    );
  };
  const showDrop = (r: DropResult | null) => {
    setMarker(r?.marker ?? null);
    // The frame a device or an area moves into is outlined.
    setInto(r && (r.ops.length > 0 || r.loose) && r.marker.frame ? (absoluteBox(graph, positions, r.marker.frame) ?? null) : null);
  };
  const onNodesChange = (changes: NodeChangeset<FlowNode>) => {
    const sized = changes.getByType("dimensions").filter((c) => c.dimensions);
    if (sized.length > 0) {
      setMeasured((m) => {
        const next = new Map(m);
        for (const c of sized) next.set(c.id, c.dimensions!);
        return next;
      });
    }
    for (const c of changes.getByType("position")) if (c.position && c.dragging) setDrag({ id: c.id, position: c.position });
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files.length > 0) {
      void openFiles([...e.dataTransfer.files]);
      return;
    }
    setMarker(null);
    setInto(null);
    const part = readPart(e.dataTransfer);
    if (!part || !editing) return;
    // A part goes into the frame and at the place in its rows where it is dropped.
    const key = dropPart(part, graph, positions, screenToFlowPosition({ x: e.clientX, y: e.clientY }), remPx());
    // It is where it was dropped: no need to bring it into view.
    if (key) revealed.current.add(key);
  };
  // While a part is dragged from the parts list, show where it would go (as for a moved node).
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    const part = draggedPart();
    if (!part || !editing) return;
    const p = previewPart(part, graph, positions, screenToFlowPosition({ x: e.clientX, y: e.clientY }), remPx());
    setMarker(p.marker ?? null);
    setInto(p.frame !== null ? (absoluteBox(graph, positions, p.frame) ?? null) : null);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) return;
    setMarker(null);
    setInto(null);
  };

  // A loose "?" / "×" just added (e.g. by a click, at the top level) is brought into view.
  const selected = useUiStore((s) => s.selected);
  const pane = useRef<HTMLDivElement>(null);
  const revealed = useRef(new Set<string>());
  useEffect(() => {
    if (!selected?.startsWith("loose:") || revealed.current.has(selected)) return;
    const box = absoluteBox(graph, positions, selected);
    const rect = pane.current?.getBoundingClientRect();
    if (!box || !rect) return;
    revealed.current.add(selected);
    const { x, y, zoom } = getViewport();
    const left = box.x * zoom + x;
    const top = box.y * zoom + y;
    const inView = left >= 0 && top >= 0 && left + box.width * zoom <= rect.width && top + box.height * zoom <= rect.height;
    if (!inView) void setCenter(box.x + box.width / 2, box.y + box.height / 2, { zoom, duration: 200 });
  }, [selected, graph, positions, getViewport, setCenter]);

  return (
    <div ref={pane} className="relative min-h-0 flex-1" onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} data-testid="canvas">
      <ReactFlow
        nodes={shown}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDrag={(event, n) => showDrop(dropOf(event, n))}
        onNodeDragStop={(event, n) => {
          const r = dropOf(event, n);
          if (r) applyDrop(r);
          setDrag(null);
          showDrop(null);
        }}
        nodesConnectable={editing}
        deleteKeyCode={null}
        onConnectEnd={onConnectEnd}
        onNodeClick={(_, n) => select(n.id)}
        onNodeMouseEnter={(_, n) => n.type !== "area" && setHovered(n.id)}
        onNodeMouseLeave={() => setHovered(null)}
        onEdgeClick={(_, e) => select(e.id)}
        onPaneClick={() => select(null)}
        fitView
        fitViewOptions={FIT}
        minZoom={0.1}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
        <SegmentRegions graph={graph} positions={positions} />
        <Legend />
        {marker && (
          <ViewportPortal>
            <div
              data-testid="drop-marker"
              className="pointer-events-none absolute rounded bg-ring"
              style={{ transform: `translate(${marker.x}px, ${marker.y}px)`, width: marker.width, height: marker.height }}
            />
          </ViewportPortal>
        )}
        {into && (
          <ViewportPortal>
            <div
              data-testid="drop-frame"
              className="pointer-events-none absolute rounded-lg outline-2 outline-dashed outline-ring"
              style={{ transform: `translate(${into.x}px, ${into.y}px)`, width: into.width, height: into.height }}
            />
          </ViewportPortal>
        )}
      </ReactFlow>
      {nodes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">{T.dropHint}</p>
      )}
    </div>
  );
}
