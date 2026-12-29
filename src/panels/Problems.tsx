// The problems panel: counts in the status bar, the list below the canvas, by file: the drawnw
// file, then each view file with something to report.
import { useReactFlow } from "@xyflow/react";
import { ChevronDown, ChevronUp, CircleAlert, TriangleAlert } from "lucide-react";
import { T } from "@/app/text";
import type { Diagnostic } from "@/shared/check";
import type { Graph } from "@/shared/drawing";
import { targetOf } from "@/diagram/marks";
import { cn } from "@/lib/utils";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { useUiStore } from "@/store/ui";

const FOCUS = { maxZoom: 1, duration: 300, padding: 0.4 };

function useFocus(graph: Graph) {
  const { fitView } = useReactFlow();
  return (d: Diagnostic) => {
    const ui = useUiStore.getState();
    ui.setView("diagram");
    const t = targetOf(useWorkspace.getState().facts, d.pointer);
    switch (t.kind) {
      case "node":
      case "port":
        ui.select(t.key);
        void fitView({ ...FOCUS, nodes: [{ id: t.key }] });
        break;
      case "link": {
        ui.select(t.key);
        const e = graph.edges.find((x) => x.key === t.key);
        if (e) void fitView({ ...FOCUS, nodes: [{ id: e.source }, { id: e.target }] });
        break;
      }
      case "circuit":
      case "segment":
        ui.select(null);
        ui.setPanel(t.kind === "circuit" ? "circuits" : "segments");
        requestAnimationFrame(() =>
          document.querySelector(`[data-testid="${t.kind}-${t.index}"]`)?.scrollIntoView({ block: "nearest" }),
        );
        break;
      case "none":
        // `/` or `/network…`: the network's properties.
        ui.select(null);
        ui.setPanel("properties");
        break;
    }
  };
}

/** One problem in the list. */
function Problem({ d, onClick }: { d: Diagnostic; onClick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-start gap-2 px-4 py-1 text-left hover:bg-muted" data-testid="problem">
        {d.severity === "error" ? (
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-[var(--diag-error)]" />
        ) : (
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-[var(--diag-warning)]" />
        )}
        <span className={cn("w-12 shrink-0 font-mono text-xs leading-5 text-muted-foreground")}>{d.rule}</span>
        <span className="flex-1">{d.message}</span>
        <span className="shrink-0 font-mono text-xs leading-5 text-muted-foreground">{d.pointer || "/"}</span>
      </button>
    </li>
  );
}

/** A file's heading in the list. */
function Heading({ title, testId }: { title: string; testId: string }) {
  return (
    <li className="bg-muted/50 px-4 py-0.5 text-xs font-medium text-muted-foreground" data-testid={testId}>
      {title}
    </li>
  );
}

export function Problems({ graph }: { graph: Graph }) {
  const result = useDiagnosticsStore((s) => s.result);
  const views = useDiagnosticsStore((s) => s.views);
  const error = useDiagnosticsStore((s) => s.error);
  const notice = useUiStore((s) => s.notice);
  const open = useUiStore((s) => s.problemsOpen);
  const setOpen = useUiStore((s) => s.setProblemsOpen);
  const focus = useFocus(graph);
  const diagnostics = result?.diagnostics ?? [];
  const viewsWith = views.filter((v) => v.result.diagnostics.length > 0);
  const errors = (result?.errorCount ?? 0) + views.reduce((n, v) => n + v.result.errorCount, 0);
  const warnings = (result?.warningCount ?? 0) + views.reduce((n, v) => n + v.result.warningCount, 0);
  // A view's problem shows that view.
  const show = (view: string) => {
    useUiStore.getState().setView("diagram");
    useSession.getState().setActiveView(view);
  };

  return (
    <footer className="border-t text-sm" data-testid="status">
      <div className="flex items-center gap-4 px-4 py-1.5">
        {error ? (
          <span className="text-destructive">{error}</span>
        ) : result ? (
          <button type="button" className="flex items-center gap-1" onClick={() => setOpen(!open)} data-testid="problems-toggle">
            {open ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
            {T.problems(errors, warnings)}
          </button>
        ) : (
          <span className="text-muted-foreground">{T.checking}</span>
        )}
        {notice && (
          <span className="text-destructive" data-testid="notice">
            {notice}
          </span>
        )}
      </div>
      {open && (diagnostics.length > 0 || viewsWith.length > 0) && (
        <ul className="max-h-48 overflow-y-auto border-t" data-testid="problems">
          {diagnostics.length > 0 && <Heading title={T.problemsFacts} testId="problems-facts" />}
          {diagnostics.map((d, i) => (
            <Problem key={`f${i}`} d={d} onClick={() => focus(d)} />
          ))}
          {viewsWith.map((v) => [
            <Heading key={`h${v.view}`} title={T.problemsView(v.title)} testId={`problems-view-${v.view}`} />,
            ...v.result.diagnostics.map((d, i) => <Problem key={`${v.view}-${i}`} d={d} onClick={() => show(v.view)} />),
          ])}
        </ul>
      )}
    </footer>
  );
}
