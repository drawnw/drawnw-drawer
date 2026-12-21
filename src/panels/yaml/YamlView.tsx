// The YAML tab: read-only, with check results underlined.
// Loaded on first use (Monaco is large).
import { useEffect, useRef } from "react";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useWorkspace } from "@/store/workspace";
import { factsText } from "@/usecase/command/files";
import { monaco } from "./monaco";

export default function YamlView() {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const text = useWorkspace((s) => factsText(s));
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
    // Spans refer to the checked text; skip them while the check of this text is pending.
    const markers =
      checked === text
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
  }, [text, checked, diagnostics]);

  return <div ref={host} className="h-full w-full" data-testid="yaml-view" />;
}
