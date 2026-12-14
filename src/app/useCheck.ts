// Checks the document whenever it changes: YAML → core worker, 300ms after the last change.
import { useEffect } from "react";
import { coreClient } from "@/core/client";
import { createCheckScheduler } from "@/core/scheduler";
import { toYaml } from "@/core/yaml";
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
    const run = (doc: unknown) => scheduler.schedule(toYaml(doc));
    run(useDocumentStore.getState().document);
    const unsubscribe = useDocumentStore.subscribe((s, prev) => {
      if (s.document !== prev.document) run(s.document);
    });
    return () => {
      unsubscribe();
      scheduler.dispose();
    };
  }, []);
}
