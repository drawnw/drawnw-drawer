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
import { edgeTypes, nodeTypes } from "@/diagram/types";
import { type FlowEdge, type FlowNode, focusOf } from "@/diagram/flow";
import { SegmentRegions } from "@/diagram/SegmentRegions";
import { SegmentLegend } from "@/panels/SegmentLegend";
import { TapDialog } from "@/panels/TapDialog";
import { draggedPart, readPart } from "@/panels/partList";
import type { Box } from "@/shared/grid";
import type { Scene } from "@/shared/scene";
import { useSession } from "@/store/session";
import { useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { cn } from "@/lib/utils";
import { applyDrop, type Drop, dropPart, planDrop, previewPart } from "@/usecase/command/drag";
import { deleteShown, drawLine, tapChoices } from "@/usecase/command/edit";
import { remoteElk } from "@/usecase/scene";
import { openChosen } from "./open";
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

/** Nodes that can be dragged: devices, clouds, area frames and buses. */
const DRAGGABLE = new Set(["device", "cloud", "area", "segment"]);

/** Whether a node can be dragged: also a loose "?" / "×", lined up like a device. */
function draggable(n: FlowNode): boolean {
  if (n.type === "area") return !n.data.unassigned;
  if (n.type === "unknown" || n.type === "none") return n.data.loose === true;
  return DRAGGABLE.has(n.type ?? "");
}

/** The px of 1rem: the root font size, as the browser is set. */
const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

const NO_SEGMENTS: string[] = [];

export function Canvas({ nodes, edges, scene }: { nodes: FlowNode[]; edges: FlowEdge[]; scene: Scene | null }) {
  const { screenToFlowPosition, fitView, getInternalNode, getViewport, setCenter } = useReactFlow();
  const facts = useWorkspace((s) => s.facts);
  const view = useSession((s) => s.activeView);
  const kind = useWorkspace((s) => s.views.find((x) => x.id === view)?.kind);
  // Segment regions are kind diagram's: in a bus view, show.segments names the buses.
  const segments = useWorkspace((s) => {
    const v = s.views.find((x) => x.id === view);
    return v?.kind === "diagram" ? (v.show.segments ?? NO_SEGMENTS) : NO_SEGMENTS;
  });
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
        const selected = useUiStore.getState().selected;
        if (scene && selected !== null) {
          void deleteShown(scene.graph, selected);
          useUiStore.getState().select(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, scene]);

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const from = state.fromNode?.id;
      const to = nodeAt(event);
      if (!from || !to || !scene || view === null) return;
      // A bus view: a line from a device to a bus puts one of its interfaces in the segment.
      if (kind === "bus") {
        if (from === to) return;
        void tapChoices(scene.graph, from, to).then((choices) => {
          if (choices) useUiStore.getState().setTapping(choices);
          else useUiStore.getState().setNotice(T.cannotTap);
        });
        return;
      }
      // Nothing moves in any view: a line is added to the diagrams as they are.
      // Drawn as a cable; its type is changed in its properties.
      void drawLine(remoteElk, view, scene.graph, from, to, "cable").then(
        (ok) => ok || useUiStore.getState().setNotice(T.cannotConnect),
      );
    },
    [scene, view, kind],
  );

  // While dragging, the dragged node follows the pointer; the drop sets its row and column (and maybe its area).
  const [drag, setDrag] = useState<{ id: string; position: XYPosition } | null>(null);
  const [marker, setMarker] = useState<Box | null>(null);
  const [ghost, setGhost] = useState<Box | null>(null);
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
  const dropOf = (event: MouseEvent | TouchEvent, n: Node): Drop | null => {
    const abs = getInternalNode(n.id)?.internals.positionAbsolute;
    if (!abs || !scene) return null;
    const box = { x: abs.x, y: abs.y, width: n.width ?? 0, height: n.height ?? 0 };
    // Its column by its left edge, its row by its middle; an area frame goes into the
    // frame under the pointer.
    return planDrop(scene, useWorkspace.getState().facts, n.id, box, { x: abs.x, y: abs.y + box.height / 2 }, screenToFlowPosition(clientPoint(event)), remPx());
  };
  const showDrop = (r: Drop | null) => {
    setMarker(r?.marker ?? null);
    setGhost(r?.ghost ?? null);
    // The frame it goes into is outlined, whether it moves there or stays.
    setInto(r && r.frame !== null ? (scene?.coords[r.frame] ?? null) : null);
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
      void openChosen([...e.dataTransfer.files]);
      return;
    }
    showDrop(null);
    const part = readPart(e.dataTransfer);
    if (!part || !editing || !scene || view === null) return;
    // A part goes into the frame and at the place in its rows where it is dropped.
    void dropPart(view, scene, part, screenToFlowPosition({ x: e.clientX, y: e.clientY }), remPx()).then((key) => {
      // It is where it was dropped: no need to bring it into view.
      revealed.current.add(key);
      select(key);
    });
  };
  // While a part is dragged from the parts list, show where it would go (as for a moved node).
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    const part = draggedPart();
    if (!part || !editing || !scene) return;
    const p = previewPart(scene, useWorkspace.getState().facts, part, screenToFlowPosition({ x: e.clientX, y: e.clientY }), remPx());
    showDrop(p);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget.contains(e.relatedTarget as globalThis.Node | null)) return;
    showDrop(null);
  };

  // A loose "?" / "×" just added (e.g. by a click, at the top level) is brought into view.
  const selected = useUiStore((s) => s.selected);
  const pane = useRef<HTMLDivElement>(null);
  const revealed = useRef(new Set<string>());
  useEffect(() => {
    if (!selected?.startsWith("loose:") || revealed.current.has(selected)) return;
    const box = scene?.coords[selected];
    const rect = pane.current?.getBoundingClientRect();
    if (!box || !rect) return;
    revealed.current.add(selected);
    const { x, y, zoom } = getViewport();
    const left = box.x * zoom + x;
    const top = box.y * zoom + y;
    const inView = left >= 0 && top >= 0 && left + box.width * zoom <= rect.width && top + box.height * zoom <= rect.height;
    if (!inView) void setCenter(box.x + box.width / 2, box.y + box.height / 2, { zoom, duration: 200 });
  }, [selected, scene, getViewport, setCenter]);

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
          if (r && view !== null) void applyDrop(view, r);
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
        {scene && <SegmentRegions facts={facts} scene={scene} segments={segments} />}
        <SegmentLegend editing={editing} />
        {into && (
          <ViewportPortal>
            <div
              data-testid="drop-frame"
              className="pointer-events-none absolute rounded-lg outline-2 outline-dashed outline-ring"
              style={{ transform: `translate(${into.x}px, ${into.y}px)`, width: into.width, height: into.height }}
            />
          </ViewportPortal>
        )}
        {ghost && (
          <ViewportPortal>
            {/* Where it will be drawn: shaded, in front, so it shows where it overlaps others. */}
            <div
              data-testid="drop-ghost"
              className="pointer-events-none absolute rounded-md border-2 border-dashed border-ring bg-ring/15"
              style={{ transform: `translate(${ghost.x}px, ${ghost.y}px)`, width: ghost.width, height: ghost.height }}
            />
          </ViewportPortal>
        )}
        {marker && (
          <ViewportPortal>
            <div
              data-testid="drop-marker"
              className="pointer-events-none absolute rounded bg-ring"
              style={{ transform: `translate(${marker.x}px, ${marker.y}px)`, width: marker.width, height: marker.height }}
            />
          </ViewportPortal>
        )}
      </ReactFlow>
      <TapDialog graph={scene?.graph} />
      {nodes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">{T.dropHint}</p>
      )}
    </div>
  );
}
