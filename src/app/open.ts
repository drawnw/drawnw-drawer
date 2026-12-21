// Opening files from the screen: the file picker or a drop on the canvas.
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { openFiles, type Problem } from "@/usecase/command/files";
import { T } from "./text";

function message(p: Problem): string {
  switch (p.reason) {
    case "unreadable":
      return `${T.loadFailed(p.path)}${p.message ? `: ${p.message}` : ""}`;
    case "extra":
      return T.extraFile(p.path);
    case "noSource":
      return T.noSource(p.path);
  }
}

/** Opens files, tells which were not used, and shows the whole diagram. */
export async function openChosen(files: readonly File[]): Promise<void> {
  const ui = useUiStore.getState();
  ui.setNotice(null);
  try {
    const before = useWorkspace.getState();
    const problems = await openFiles(files);
    if (problems.length > 0) ui.setNotice(problems.map(message).join(" / "));
    const after = useWorkspace.getState();
    if (after.source !== before.source) {
      // Another drawnw file: its check results are to come.
      useDiagnosticsStore.setState({ result: null });
      ui.select(null);
    }
    if (after.views !== before.views) ui.requestFit();
  } catch (e) {
    ui.setNotice(`${T.loadFailed(files.map((f) => f.name).join(", "))}: ${e instanceof Error ? e.message : String(e)}`);
  }
}
