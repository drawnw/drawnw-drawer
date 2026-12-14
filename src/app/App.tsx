import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { FolderOpen } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { useDiagram } from "@/diagram/useDiagram";
import { openFiles } from "@/io/open";
import { isObject } from "@/model/draft";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { T } from "./text";
import { InterfaceDialog } from "@/panels/InterfaceDialog";
import { LinkTypePicker } from "@/panels/LinkTypePicker";
import { Parts } from "@/panels/Parts";
import { Problems } from "@/panels/Problems";
import { SidePanel } from "@/panels/SidePanel";
import { Canvas } from "./Canvas";
import { toYaml } from "@/core/yaml";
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
      <div className="ml-auto flex items-center gap-4">
        <LinkTypePicker />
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

function Workspace() {
  const { nodes, edges, graph, positions, marks } = useDiagram();
  const editing = useUiStore((s) => s.mode === "edit");
  return (
    <>
      <div className="flex min-h-0 flex-1">
        {editing && <Parts />}
        <Canvas nodes={nodes} edges={edges} graph={graph} positions={positions} />
        <SidePanel graph={graph} marks={marks} />
      </div>
      <Problems graph={graph} />
    </>
  );
}

// For tests and debugging in the browser console: the YAML of the current document.
(window as unknown as { __drawnw: unknown }).__drawnw = { yaml: () => toYaml(useDocumentStore.getState().document) };

export function App() {
  useCheck();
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
