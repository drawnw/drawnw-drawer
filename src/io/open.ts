// Opening files: drawnw YAML and/or the layout file, together or separately.
import { T } from "@/app/text";
import { coreClient } from "@/core/client";
import { LAYOUT_SUFFIX, readLayoutFile } from "@/layout/file";
import type { LayoutHints } from "@/layout/hints";
import { useDiagnosticsStore } from "@/store/diagnostics";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";

export type FileRole = "yaml" | "layout" | "other";

export function fileRole(name: string): FileRole {
  const lower = name.toLowerCase();
  if (lower.endsWith(LAYOUT_SUFFIX)) return "layout";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "yaml";
  return "other";
}

/** "network.yaml" → "network" */
export function baseName(name: string): string {
  return name.replace(/\.(ya?ml)$/i, "").replace(new RegExp(`${LAYOUT_SUFFIX.replace(/\./g, "\\.")}$`, "i"), "");
}

export async function openFiles(files: readonly File[]): Promise<void> {
  const { setNotice } = useUiStore.getState();
  setNotice(null);
  const yaml = files.find((f) => fileRole(f.name) === "yaml");
  const layoutFile = files.find((f) => fileRole(f.name) === "layout");

  let hints: LayoutHints | undefined;
  if (layoutFile) {
    try {
      hints = readLayoutFile(await layoutFile.text());
    } catch {
      setNotice(T.loadFailed(layoutFile.name));
    }
  }

  if (yaml) {
    const text = await yaml.text();
    let result;
    try {
      result = await coreClient().call("parse", text, navigator.language);
    } catch (e) {
      setNotice(`${T.loadFailed(yaml.name)}: ${e instanceof Error ? e.message : String(e)}`);
      return;
    }
    if (!result.ok) {
      const first = result.diagnostics[0];
      setNotice(`${T.loadFailed(yaml.name)}: ${first ? `${first.span ? `${first.span.start.line} 行目: ` : ""}${first.message}` : ""}`);
      return;
    }
    useDocumentStore
      .getState()
      .reset(result.value, { name: baseName(yaml.name), text, value: result.value, hasComments: result.hasComments }, hints);
    useDiagnosticsStore.setState({ result: null });
    useUiStore.getState().select(null);
    useUiStore.getState().requestFit();
  } else if (hints) {
    useDocumentStore.getState().setLayout(hints);
  } else if (files.length > 0) {
    setNotice(T.loadFailed(files.map((f) => f.name).join(", ")));
  }
}
