// The YAML tab: the files as they would be written, read-only — the
// drawnw file with check results underlined, and the file of each view. Loaded on first use
// (Monaco is large).
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { factsText, viewFiles, type ViewFile } from "@/usecase/command/files";
import { remoteElk } from "@/usecase/scene";
import { monaco } from "./monaco";

/** The view files, written again whenever the facts, the views or the loose "?" / "×" change. */
function useViewFiles(): ViewFile[] {
  const facts = useWorkspace((s) => s.facts);
  const views = useWorkspace((s) => s.views);
  const loose = useSession((s) => s.loose);
  const fileName = useWorkspace((s) => s.fileName);
  const [files, setFiles] = useState<ViewFile[]>([]);
  useEffect(() => {
    let current = true;
    viewFiles(remoteElk).then(
      (f) => current && setFiles(f),
      () => current && setFiles([]),
    );
    return () => {
      current = false;
    };
  }, [facts, views, loose, fileName]);
  return files;
}

export default function YamlView() {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const factsName = useWorkspace((s) => s.fileName);
  const factsYaml = useWorkspace((s) => factsText(s));
  const files = useViewFiles();
  // The file shown: the drawnw file (null) or a view's (its id).
  const [shown, setShown] = useState<string | null>(null);
  const file = shown !== null ? files.find((f) => f.view === shown) : undefined;
  const text = file ? file.text : factsYaml;
  const checked = useDiagnosticsStore((s) => s.yaml);
  const diagnostics = useDiagnosticsStore((s) => s.result?.diagnostics);

  useEffect(() => {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    editor.current = monaco.editor.create(host.current!, {
      language: "yaml",
      readOnly: true,
      // Squiggles are drawn only in editable editors by default.
      renderValidationDecorations: "on",
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 13,
      theme: dark ? "vs-dark" : "vs",
    });
    return () => {
      editor.current?.getModel()?.dispose();
      editor.current?.dispose();
      editor.current = null;
    };
  }, []);

  useEffect(() => {
    const model = editor.current?.getModel();
    if (model && model.getValue() !== text) model.setValue(text);
  }, [text]);

  useEffect(() => {
    const model = editor.current?.getModel();
    if (!model) return;
    // Spans refer to the checked text (the drawnw file); skip them while its check is pending.
    const markers =
      !file && checked === text
        ? (diagnostics ?? []).flatMap((d) =>
            d.span
              ? [
                  {
                    severity: d.severity === "error" ? monaco.MarkerSeverity.Error : monaco.MarkerSeverity.Warning,
                    message: `${d.rule}: ${d.message}`,
                    startLineNumber: d.span.start.line,
                    startColumn: d.span.start.column,
                    endLineNumber: d.span.end.line,
                    endColumn: Math.max(d.span.end.column, d.span.start.column + 1),
                  },
                ]
              : [],
          )
        : [];
    monaco.editor.setModelMarkers(model, "drawnw", markers);
  }, [text, file, checked, diagnostics]);

  const tab = (key: string | null, name: string) => (
    <button
      key={key ?? ""}
      type="button"
      role="tab"
      aria-selected={(file?.view ?? null) === key}
      title={name}
      data-testid={key === null ? "yaml-file-facts" : `yaml-file-${key}`}
      onClick={() => setShown(key)}
      className={cn("max-w-72 truncate px-3 py-1 text-xs", (file?.view ?? null) === key ? "border-b-2 border-primary font-semibold" : "text-muted-foreground")}
    >
      {name}
    </button>
  );
  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex overflow-x-auto border-b" role="tablist" aria-label="ファイル">
        {tab(null, factsName)}
        {files.map((f) => tab(f.view, f.path))}
      </div>
      <div ref={host} className="min-h-0 w-full flex-1" data-testid="yaml-view" />
    </div>
  );
}
