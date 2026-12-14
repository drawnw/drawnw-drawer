// Checks the document whenever it changes: YAML → core worker, 300ms after the last change.
import { useEffect } from "react";
import { coreClient } from "@/core/client";
import { createCheckScheduler } from "@/core/scheduler";
import { currentYaml } from "@/io/export";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useDocumentStore } from "@/store/document";
import { T } from "./text";

export function useCheck() {
  useEffect(() => {
    const { setResult, setError } = useDiagnosticsStore.getState();
    const scheduler = createCheckScheduler(
      (yaml) => coreClient().call("check", yaml, navigator.language),
      (result, yaml) => setResult(result, yaml),
      (e) => setError(T.coreFailed(e instanceof Error ? e.message : String(e))),
    );
    // The checked text is the one that would be written (the opened file while unchanged),
    // so the spans match the YAML tab and the file.
    const run = () => scheduler.schedule(currentYaml(useDocumentStore.getState()));
    run();
    const unsubscribe = useDocumentStore.subscribe((s, prev) => {
      if (s.document !== prev.document || s.source !== prev.source) run();
    });
    return () => {
      unsubscribe();
      scheduler.dispose();
    };
  }, []);
}
