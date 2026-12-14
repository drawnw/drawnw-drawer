// Document + layout hints → laid-out React Flow nodes and edges. Only the latest layout is used.
import { useEffect, useMemo, useState } from "react";
import { T } from "@/app/text";
import { type Positions } from "@/layout/elk";
import { layoutGraph } from "@/layout/client";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { toFlow } from "./flow";
import { marksOf } from "./marks";
import { toGraph } from "./graph";

const EMPTY: Positions = new Map();

export function useDiagram() {
  const document = useDocumentStore((s) => s.document);
  const layout = useDocumentStore((s) => s.layout);
  const loose = useUiStore((s) => s.looseUnknowns);
  const selected = useUiStore((s) => s.selected);
  const graph = useMemo(() => toGraph(document, loose), [document, loose]);
  const [laidOut, setLaidOut] = useState<{ graph: ReturnType<typeof toGraph>; positions: Positions } | null>(null);

  useEffect(() => {
    let current = true;
    layoutGraph(graph, layout).then(
      (positions) => current && setLaidOut({ graph, positions }),
      (e: Error) => current && useUiStore.getState().setNotice(`${T.layoutFailed}: ${e.message}`),
    );
    return () => {
      current = false;
    };
  }, [graph, layout]);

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
  return { ...flow, graph: laidOut?.graph ?? graph, positions: laidOut?.positions ?? EMPTY, marks };
}
