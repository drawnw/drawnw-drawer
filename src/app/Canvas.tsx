// The diagram canvas: drop parts, draw lines, select, delete.
import { Background, Controls, type FinalConnectionState, ReactFlow, useReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useRef } from "react";
import type { Graph } from "@/diagram/graph";
import { edgeTypes, nodeTypes } from "@/diagram/types";
import type { FlowEdge, FlowNode } from "@/diagram/flow";
import { openFiles } from "@/io/open";
import { readPart } from "@/panels/partList";
import { useUiStore } from "@/store/ui";
import { deleteSelected, drawLine, placePart } from "./actions";
import { T } from "./text";

/** The node under the pointer, if any (lines end wherever they are dropped on a node). */
function nodeAt(event: MouseEvent | TouchEvent): string | null {
  const touch = "changedTouches" in event ? event.changedTouches[0] : undefined;
  const x = touch ? touch.clientX : (event as MouseEvent).clientX;
  const y = touch ? touch.clientY : (event as MouseEvent).clientY;
  for (const el of document.elementsFromPoint(x, y)) {
    const node = el.closest<HTMLElement>(".react-flow__node");
    // Site frames are not line ends.
    if (node && !node.classList.contains("react-flow__node-site")) return node.dataset.id ?? null;
  }
  return null;
}

const FIT = { maxZoom: 1, padding: 0.15 };

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function Canvas({ nodes, edges, graph }: { nodes: FlowNode[]; edges: FlowEdge[]; graph: Graph }) {
  const { screenToFlowPosition, fitView } = useReactFlow();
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
      if (!editing || isTyping(e.target) || useUiStore.getState().pendingLink) return;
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

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files.length > 0) {
      void openFiles([...e.dataTransfer.files]);
      return;
    }
    const part = readPart(e.dataTransfer);
    if (!part || !editing) return;
    // A device dropped inside a site frame belongs to that site.
    const at = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const frame = nodes.find(
      (n) => n.type === "site" && !n.data.unassigned && at.x >= n.position.x && at.x <= n.position.x + (n.width ?? 0) && at.y >= n.position.y && at.y <= n.position.y + (n.height ?? 0),
    );
    const site = frame ? graph.sites.find((s) => s.key === frame.id)?.id : undefined;
    placePart(part, site);
  };

  return (
    <div className="relative min-h-0 flex-1" onDragOver={(e) => e.preventDefault()} onDrop={onDrop} data-testid="canvas">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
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
      </ReactFlow>
      {nodes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">{T.dropHint}</p>
      )}
    </div>
  );
}
