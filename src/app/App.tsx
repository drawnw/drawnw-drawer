import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FolderOpen, Redo2, Undo2 } from "lucide-react";
import { lazy, Suspense, useRef } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useDiagram } from "@/diagram/useDiagram";
import { currentYaml } from "@/io/export";
import { openFiles } from "@/io/open";
import { isObject } from "@/model/draft";
import { ExportButton } from "@/panels/ExportButton";
import { InterfaceDialog } from "@/panels/InterfaceDialog";
import { LinkTypePicker } from "@/panels/LinkTypePicker";
import { Parts } from "@/panels/Parts";
import { Problems } from "@/panels/Problems";
import { SidePanel } from "@/panels/SidePanel";
import { cn } from "@/lib/utils";
import { redo, undo, useDocumentStore } from "@/store/document";
import { type Mode, useUiStore } from "@/store/ui";
import { Canvas } from "./Canvas";
import { T } from "./text";
import { useCheck } from "./useCheck";
import { useShortcuts } from "./useShortcuts";

// Monaco is loaded the first time the YAML tab is opened.
const YamlView = lazy(() => import("@/panels/yaml/YamlView"));

function networkName(doc: unknown): string {
  const n = isObject(doc) && isObject(doc.network) ? doc.network.name : undefined;
  return typeof n === "string" && n !== "" ? n : T.appName;
}

function UndoRedo() {
  const canUndo = useStore(useDocumentStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useDocumentStore.temporal, (s) => s.futureStates.length > 0);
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
  const name = useDocumentStore((s) => networkName(s.document));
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
        {mode === "edit" && <LinkTypePicker />}
        <input
          ref={input}
          type="file"
          multiple
          accept=".yaml,.yml,.json"
          className="hidden"
          data-testid="open-input"
          onChange={(e) => {
            void openFiles([...(e.target.files ?? [])]);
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

function CenterTabs() {
  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  return (
    <div className="flex border-b text-sm" role="tablist">
      {(["diagram", "yaml"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          data-testid={`view-${v}`}
          onClick={() => setView(v)}
          className={cn("px-4 py-1.5", view === v ? "border-b-2 border-primary font-semibold" : "text-muted-foreground")}
        >
          {v === "diagram" ? T.diagramTab : T.yamlTab}
        </button>
      ))}
    </div>
  );
}

function Workspace() {
  const { nodes, edges, graph, positions, marks } = useDiagram();
  const editing = useUiStore((s) => s.mode === "edit");
  const view = useUiStore((s) => s.view);
  return (
    <>
      <div className="flex min-h-0 flex-1">
        {editing && view === "diagram" && <Parts />}
        <div className="flex min-w-0 flex-1 flex-col">
          <CenterTabs />
          {/* The diagram stays mounted so its viewport is kept while the YAML tab is open. */}
          <div className={cn("min-h-0 flex-1", view === "diagram" ? "flex" : "hidden")}>
            <Canvas nodes={nodes} edges={edges} graph={graph} positions={positions} />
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
    </>
  );
}

// For tests and debugging in the browser console: the YAML that would be written.
(window as unknown as { __drawnw: unknown }).__drawnw = { yaml: () => currentYaml(useDocumentStore.getState()) };

export function App() {
  useCheck();
  useShortcuts();
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-background text-foreground">
        <Header />
        <Workspace />
      </div>
      <InterfaceDialog />
    </ReactFlowProvider>
  );
}
