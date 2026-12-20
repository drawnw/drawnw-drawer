// Document + layout hints → laid-out React Flow nodes and edges. Only the latest layout is used.
import { createElement, useEffect, useMemo, useState } from "react";
import { T } from "@/app/text";
import { type Metrics, type Positions } from "@/layout/elk";
import { withLooseHints } from "@/layout/hints";
import { predictSides } from "@/layout/sides";
import { layoutGraph } from "@/layout/client";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { toFlow } from "./flow";
import { marksOf } from "./marks";
import { toGraph } from "./graph";
import { SizeProbe } from "./SizeProbe";

const EMPTY: Positions = new Map();

export function useDiagram() {
  const document = useDocumentStore((s) => s.document);
  const saved = useDocumentStore((s) => s.layout);
  const loose = useUiStore((s) => s.loosePlaceholders);
  const looseAreas = useUiStore((s) => s.looseAreas);
  const looseHints = useUiStore((s) => s.looseHints);
  const selected = useUiStore((s) => s.selected);
  // Loose "?" / "×" are laid out like devices, with their own (unsaved) area and hints.
  const graph = useMemo(() => toGraph(document, loose, looseAreas), [document, loose, looseAreas]);
  const layout = useMemo(() => withLooseHints(saved, looseHints), [saved, looseHints]);
  const [laidOut, setLaidOut] = useState<{ graph: ReturnType<typeof toGraph>; positions: Positions } | null>(null);

  // Devices are measured with their port names (on the sides they will be on) before the layout.
  const sides = useMemo(() => predictSides(graph, layout), [graph, layout]);
  const [measured, setMeasured] = useState<{ sides: typeof sides; metrics: Metrics } | null>(null);
  const probe = createElement(SizeProbe, { graph, sides, onMeasure: (metrics: Metrics) => setMeasured({ sides, metrics }) });

  useEffect(() => {
    if (measured?.sides !== sides) return;
    let current = true;
    layoutGraph(graph, layout, measured.metrics).then(
      (positions) => current && setLaidOut({ graph, positions }),
      (e: Error) => current && useUiStore.getState().setNotice(`${T.layoutFailed}: ${e.message}`),
    );
    return () => {
      current = false;
    };
  }, [graph, layout, sides, measured]);

  // Until the new layout arrives, keep showing the previous one.
  const diagnostics = useDiagnosticsStore((s) => s.result?.diagnostics);
  const marks = useMemo(() => {
    const drawn = new Set(graph.nodes.flatMap((n) => (n.kind === "device" ? n.ports.map((p) => `${n.key}#${p}`) : [])));
    return marksOf(document, diagnostics ?? [], drawn);
  }, [document, graph, diagnostics]);
  const flow = useMemo(
    () => (laidOut ? toFlow(laidOut.graph, laidOut.positions, selected, marks) : { nodes: [], edges: [] }),
    [laidOut, selected, marks],
  );
  return { ...flow, graph: laidOut?.graph ?? graph, positions: laidOut?.positions ?? EMPTY, marks, probe };
}
