// Checks the drawnw file whenever the facts change, and every view file whenever the facts or the
// views change: their texts -> the core worker, 300ms after the last change. The texts checked are
// the ones that would be written, so the spans match the YAML tab and the files.
import { coreClient } from "@/core/client";
import { createCheckScheduler } from "@/core/scheduler";
import { useDiagnosticsStore, type ViewCheck } from "@/store/diagnostics";
import { useWorkspace } from "@/store/workspace";
import { writeView } from "./commit";
import { factsText } from "./files";

/** Each view's file checked, matched with the facts (`text`, their value `facts`). */
async function checkViews(text: string, facts: unknown): Promise<ViewCheck[]> {
  const views = useWorkspace.getState().views;
  return Promise.all(
    views.map(async (v) => {
      const written = await writeView(v, facts);
      const result = await coreClient().call("checkLayout", written.file!.text, text, navigator.language);
      return { view: v.id, title: v.title, result };
    }),
  );
}

/** Starts checking; returns how to stop. `failed` words an error of the core worker. */
export function startChecking(failed: (message: string) => string): () => void {
  const { setResult, setError, setViews } = useDiagnosticsStore.getState();
  const fail = (e: unknown) => setError(failed(e instanceof Error ? e.message : String(e)));
  const scheduler = createCheckScheduler(
    (yaml) => coreClient().call("check", yaml, navigator.language),
    (result, yaml) => setResult(result, yaml),
    fail,
  );
  // The views are checked against the state when scheduled; a newer schedule drops older results.
  let pending: { text: string; facts: unknown } = { text: "", facts: null };
  const views = createCheckScheduler(
    () => checkViews(pending.text, pending.facts),
    (checks) => setViews(checks),
    fail,
  );
  const run = () => scheduler.schedule(factsText(useWorkspace.getState()));
  const runViews = () => {
    const s = useWorkspace.getState();
    pending = { text: factsText(s), facts: s.facts };
    views.schedule("");
  };
  run();
  runViews();
  const unsubscribe = useWorkspace.subscribe((s, prev) => {
    if (s.text !== prev.text) run();
    if (s.text !== prev.text || s.views !== prev.views) runViews();
  });
  return () => {
    unsubscribe();
    scheduler.dispose();
    views.dispose();
  };
}
