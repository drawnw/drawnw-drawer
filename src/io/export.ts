// Writing the files.
import { toYaml } from "@/core/yaml";
import { LAYOUT_SUFFIX, writeLayoutFile } from "@/layout/file";
import { type DocumentState, isUnchanged, useDocumentStore } from "@/store/document";

/**
 * The YAML of the document. While the content is what was opened, that file's text is used as
 * it is, so comments and formatting survive.
 */
export function currentYaml(s: Pick<DocumentState, "document" | "source">): string {
  return isUnchanged(s) && s.source ? s.source.text : toYaml(s.document);
}

/** Writing will lose the comments of the opened file. */
export function losesComments(s: Pick<DocumentState, "document" | "source">): boolean {
  return s.source !== null && s.source.hasComments && !isUnchanged(s);
}

export interface Download {
  name: string;
  text: string;
  type: string;
}

export function exportFiles(s: Pick<DocumentState, "document" | "source" | "layout">): Download[] {
  const name = s.source?.name ?? "network";
  return [
    { name: `${name}.yaml`, text: currentYaml(s), type: "application/yaml" },
    { name: `${name}${LAYOUT_SUFFIX}`, text: writeLayoutFile(s.layout), type: "application/json" },
  ];
}

function download({ name, text, type }: Download) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads the YAML and the layout file, one after the other, without asking. */
export function downloadAll(): void {
  const store = useDocumentStore.getState();
  for (const f of exportFiles(store)) download(f);
  store.markSaved();
}
