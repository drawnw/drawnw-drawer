import { Background, Controls, ReactFlow, ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FolderOpen } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { edgeTypes, nodeTypes } from "@/diagram/types";
import { useDiagram } from "@/diagram/useDiagram";
import { openFiles } from "@/io/open";
import { isObject } from "@/model/draft";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { T } from "./text";
import { useCheck } from "./useCheck";

function networkName(doc: unknown): string {
  const n = isObject(doc) && isObject(doc.network) ? doc.network.name : undefined;
  return typeof n === "string" && n !== "" ? n : T.appName;
}

function Header() {
  const name = useDocumentStore((s) => networkName(s.document));
  const input = useRef<HTMLInputElement>(null);
  return (
    <header className="flex items-center gap-3 border-b px-4 py-2">
      <h1 className="truncate text-base font-semibold" data-testid="network-name">
        {name}
      </h1>
      <div className="ml-auto flex items-center gap-2">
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
        <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
          <FolderOpen />
          {T.open}
        </Button>
      </div>
    </header>
  );
}

function StatusBar() {
  const result = useDiagnosticsStore((s) => s.result);
  const error = useDiagnosticsStore((s) => s.error);
  const notice = useUiStore((s) => s.notice);
  return (
    <footer className="flex items-center gap-4 border-t px-4 py-1.5 text-sm" data-testid="status">
      {error ? (
        <span className="text-destructive">{error}</span>
      ) : result ? (
        <span>{T.problems(result.errorCount, result.warningCount)}</span>
      ) : (
        <span className="text-muted-foreground">{T.checking}</span>
      )}
      {notice && <span className="text-destructive" data-testid="notice">{notice}</span>}
    </footer>
  );
}

function Canvas() {
  const { nodes, edges } = useDiagram();
  return (
    <div
      className="relative min-h-0 flex-1"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void openFiles([...e.dataTransfer.files]);
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        fitView
        minZoom={0.1}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
      {nodes.length === 0 && (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          {T.dropHint}
        </p>
      )}
    </div>
  );
}

export function App() {
  useCheck();
  return (
    <ReactFlowProvider>
      <div className="flex h-screen flex-col bg-background text-foreground">
        <Header />
        <Canvas />
        <StatusBar />
      </div>
    </ReactFlowProvider>
  );
}
