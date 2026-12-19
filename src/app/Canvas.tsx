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
import type { FlowEdge, FlowNode } from "@/diagram/flow";
import { openFiles } from "@/io/open";
import { type DropResult, dropNode, frameAt } from "@/layout/drag";
import { absoluteBox, type Box, type Positions } from "@/layout/elk";
import { SegmentRegions } from "@/diagram/SegmentRegions";
import { Legend } from "@/panels/Legend";
import { useDocumentStore } from "@/store/document";
import { readPart } from "@/panels/partList";
import { useUiStore } from "@/store/ui";
import { deleteSelected, drawLine, placePart } from "./actions";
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

export function Canvas({ nodes, edges, graph, positions }: { nodes: FlowNode[]; edges: FlowEdge[]; graph: Graph; positions: Positions }) {
  const { screenToFlowPosition, fitView, getInternalNode } = useReactFlow();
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
        deleteSelected(graph);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, graph]);

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const from = state.fromNode?.id;
      const to = nodeAt(event);
      if (from && to) drawLine(graph, from, to);
    },
    [graph],
  );

  // While dragging, the dragged node follows the pointer; the drop changes hints (and maybe the area).
  const [drag, setDrag] = useState<{ id: string; position: XYPosition } | null>(null);
  const [marker, setMarker] = useState<DropResult["marker"] | null>(null);
  const [into, setInto] = useState<Box | null>(null);
  // The nodes are rebuilt from the document on every change. React Flow forgets a node's measured
  // size and handles when it is given a new object without `measured`, and then cannot start a line
  // from it until its size changes; so the measurements are kept here and passed back.
  const [measured, setMeasured] = useState<ReadonlyMap<string, { width: number; height: number }>>(new Map());
  const shown = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        measured: measured.get(n.id),
        draggable: editing && DRAGGABLE.has(n.type ?? "") && !(n.type === "area" && n.data.unassigned),
        ...(drag?.id === n.id ? { position: drag.position } : {}),
      })) as FlowNode[],
    [nodes, drag, editing, measured],
  );
  const dropOf = (event: MouseEvent | TouchEvent, n: Node): DropResult | null => {
    const abs = getInternalNode(n.id)?.internals.positionAbsolute;
    if (!abs) return null;
    const point = { x: abs.x + (n.width ?? 0) / 2, y: abs.y + (n.height ?? 0) / 2 };
    // Area frames are compared by their left edge, not their centre (they can be wide).
    const at = n.type === "area" ? { x: abs.x, y: point.y } : point;
    const { document, layout } = useDocumentStore.getState();
    // An area frame goes into the frame under the pointer.
    return dropNode(document, graph, positions, layout, n.id, at, screenToFlowPosition(clientPoint(event)));
  };
  const showDrop = (r: DropResult | null) => {
    setMarker(r?.marker ?? null);
    // The frame a device or an area moves into is outlined.
    setInto(r && r.ops.length > 0 && r.marker.frame ? (absoluteBox(graph, positions, r.marker.frame) ?? null) : null);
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
    const part = readPart(e.dataTransfer);
    if (!part || !editing) return;
    // A device or an area dropped inside an area frame (the innermost one) is in that area.
    const frame = frameAt(graph, positions, screenToFlowPosition({ x: e.clientX, y: e.clientY }));
    placePart(part, frame !== null ? graph.areas.find((a) => a.key === frame)?.id : undefined);
  };

  return (
    <div className="relative min-h-0 flex-1" onDragOver={(e) => e.preventDefault()} onDrop={onDrop} data-testid="canvas">
      <ReactFlow
        nodes={shown}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDrag={(event, n) => showDrop(dropOf(event, n))}
        onNodeDragStop={(event, n) => {
          const r = dropOf(event, n);
          if (r) useDocumentStore.getState().update(r.ops, r.hints);
          setDrag(null);
          showDrop(null);
        }}
        nodesConnectable={editing}
        deleteKeyCode={null}
        onConnectEnd={onConnectEnd}
        onNodeClick={(_, n) => select(n.id)}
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
