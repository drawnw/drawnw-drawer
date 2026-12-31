import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FolderOpen, Plus, Redo2, Undo2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { toFlow } from "@/diagram/flow";
import { marksOf } from "@/diagram/marks";
import { isObject, labelOf } from "@/model/draft";
import { ExportButton } from "@/panels/ExportButton";
import { Parts } from "@/panels/Parts";
import { Problems } from "@/panels/Problems";
import { SidePanel } from "@/panels/SidePanel";
import { addOf } from "@/panels/addView";
import { ViewTabs } from "@/panels/ViewTabs";
import { cn } from "@/lib/utils";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useSession } from "@/store/session";
import { type Mode, useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { idle } from "@/usecase/command/commit";
import { factsText, filesToSave, newWorkspace } from "@/usecase/command/files";
import { type KindTab, showTab, tabOf } from "@/usecase/command/tabs";
import { redo, undo } from "@/usecase/command/views";
import { remoteElk } from "@/usecase/scene";
import { Canvas } from "./Canvas";
import { openChosen } from "./open";
import { T } from "./text";
import { useCheck } from "./useCheck";
import { useScene } from "./useScene";
import { useShortcuts } from "./useShortcuts";

// Monaco is loaded the first time the YAML tab is opened.
const YamlView = lazy(() => import("@/panels/yaml/YamlView"));

/** The network's name, else its id. */
function networkName(doc: unknown): string {
  return (isObject(doc) ? labelOf(doc.network) : undefined) ?? T.appName;
}

function UndoRedo() {
  const canUndo = useStore(useWorkspace.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useWorkspace.temporal, (s) => s.futureStates.length > 0);
  return (
    <div className="flex items-center">
      <Button variant="ghost" size="icon" aria-label={T.undo} title={`${T.undo} (Ctrl+Z)`} disabled={!canUndo} onClick={undo} data-testid="undo">
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label={T.redo} title={`${T.redo} (Ctrl+Shift+Z)`} disabled={!canRedo} onClick={redo} data-testid="redo">
        <Redo2 />
      </Button>
    </div>
  );
}

function Header() {
  const name = useWorkspace((s) => networkName(s.facts));
  const mode = useUiStore((s) => s.mode);
  const setMode = useUiStore((s) => s.setMode);
  const input = useRef<HTMLInputElement>(null);
  return (
    <header className="flex items-center gap-4 border-b px-4 py-2">
      <h1 className="truncate text-base font-semibold" data-testid="network-name">
        {name}
      </h1>
      <ToggleGroup type="single" variant="outline" size="sm" value={mode} onValueChange={(v) => v && setMode(v as Mode)}>
        <ToggleGroupItem value="edit" data-testid="mode-edit">
          {T.edit}
        </ToggleGroupItem>
        <ToggleGroupItem value="view" data-testid="mode-view">
          {T.view}
        </ToggleGroupItem>
      </ToggleGroup>
      {mode === "edit" && <UndoRedo />}
      <div className="ml-auto flex items-center gap-4">
        <input
          ref={input}
          type="file"
          multiple
          accept=".yaml,.yml,.zip"
          className="hidden"
          data-testid="open-input"
          onChange={(e) => {
            void openChosen([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
            <FolderOpen />
            {T.open}
          </Button>
          <ExportButton />
        </div>
      </div>
    </header>
  );
}

const TAB_LABEL = { diagram: T.diagramTab, bus: T.busTab, yaml: T.yamlTab } as const;

function CenterTabs() {
  const view = useUiStore((s) => s.view);
  return (
    <div className="flex border-b text-sm" role="tablist">
      {(["diagram", "bus", "yaml"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          data-testid={`view-${v}`}
          onClick={() => showTab(v)}
          className={cn("px-4 py-1.5", view === v ? "border-b-2 border-primary font-semibold" : "text-muted-foreground")}
        >
          {TAB_LABEL[v]}
        </button>
      ))}
    </div>
  );
}

/** A kind's tab with no view of that kind: editing, it offers to add one. */
function NoViews({ tab, editing }: { tab: KindTab; editing: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground" data-testid={`no-views-${tab}`}>
      <p>{T.noViews(TAB_LABEL[tab])}</p>
      {editing && (
        <Button variant="outline" size="sm" onClick={() => addOf(tab)} data-testid={`no-views-add-${tab}`}>
          <Plus />
          {tab === "bus" ? T.addBusView : T.addView}
        </Button>
      )}
    </div>
  );
}

function Workspace() {
  const onError = useCallback((message: string) => useUiStore.getState().setNotice(`${T.layoutFailed}: ${message}`), []);
  const { scene, probe } = useScene(onError);
  const facts = useWorkspace((s) => s.facts);
  const selected = useUiStore((s) => s.selected);
  const diagnostics = useDiagnosticsStore((s) => s.result?.diagnostics);
  const marks = useMemo(() => {
    const graph = scene?.graph;
    const drawn = new Set(graph ? graph.nodes.flatMap((n) => (n.kind === "device" ? n.ports.map((p) => `${n.key}#${p}`) : [])) : []);
    return marksOf(facts, diagnostics ?? [], drawn);
  }, [facts, scene, diagnostics]);
  const { nodes, edges } = useMemo(() => (scene ? toFlow(scene, selected, marks) : { nodes: [], edges: [] }), [scene, selected, marks]);
  const graph = useMemo(() => scene?.graph ?? { areas: [], nodes: [], edges: [] }, [scene]);
  const editing = useUiStore((s) => s.mode === "edit");
  const view = useUiStore((s) => s.view);
  const active = useSession((s) => s.activeView);
  const activeKind = useWorkspace((s) => s.views.find((v) => v.id === active)?.kind);
  // A kind's tab draws the view shown when it is of that kind; else the tab has no view (yet).
  const drawn = view !== "yaml" && activeKind !== undefined && tabOf(activeKind) === view;
  return (
    <>
      <div className="flex min-h-0 flex-1">
        {/* Parts are placed in diagrams only: a bus view draws what is joined to its buses. */}
        {editing && view === "diagram" && drawn && <Parts />}
        <div className="flex min-w-0 flex-1 flex-col">
          <CenterTabs />
          {view !== "yaml" && <ViewTabs tab={view} editing={editing} />}
          {view !== "yaml" && !drawn && <NoViews tab={view} editing={editing} />}
          {/* The diagram stays mounted so its viewport is kept while another tab is open. */}
          <div className={cn("min-h-0 flex-1 flex-col", drawn ? "flex" : "hidden")}>
            <Canvas nodes={nodes} edges={edges} scene={scene} />
          </div>
          {view === "yaml" && (
            <div className="min-h-0 flex-1">
              <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">{T.loadingEditor}</p>}>
                <YamlView />
              </Suspense>
            </div>
          )}
        </div>
        <SidePanel graph={graph} marks={marks} />
      </div>
      <Problems graph={graph} />
      {probe}
    </>
  );
}

// For tests and debugging in the browser console: the files that would be written, once the
// commands started have finished (edits are applied by the core worker).
(window as unknown as { __drawnw: unknown }).__drawnw = {
  yaml: async () => (await idle(), factsText(useWorkspace.getState())),
  files: async () => (await idle(), filesToSave(remoteElk)),
};

export function App() {
  // A new drawnw file, with a view of everything, until files are opened.
  useEffect(() => {
    if (useWorkspace.getState().views.length === 0) newWorkspace();
  }, []);
  useCheck();
  useShortcuts();
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-background text-foreground">
        <Header />
        <Workspace />
      </div>
    </ReactFlowProvider>
  );
}
