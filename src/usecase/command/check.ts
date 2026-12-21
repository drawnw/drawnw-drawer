// Checks the drawnw file whenever the facts change: its text -> the core worker, 300ms
// after the last change. The text checked is the one that would be written, so the spans match the
// YAML tab and the file.
import { coreClient } from "@/core/client";
import { createCheckScheduler } from "@/core/scheduler";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useWorkspace } from "@/store/workspace";
import { factsText } from "./files";

/** Starts checking; returns how to stop. `failed` words an error of the core worker. */
export function startChecking(failed: (message: string) => string): () => void {
  const { setResult, setError } = useDiagnosticsStore.getState();
  const scheduler = createCheckScheduler(
    (yaml) => coreClient().call("check", yaml, navigator.language),
    (result, yaml) => setResult(result, yaml),
    (e) => setError(failed(e instanceof Error ? e.message : String(e))),
  );
  const run = () => scheduler.schedule(factsText(useWorkspace.getState()));
  run();
  const unsubscribe = useWorkspace.subscribe((s, prev) => {
    if (s.facts !== prev.facts || s.source !== prev.source) run();
  });
  return () => {
    unsubscribe();
    scheduler.dispose();
  };
}
