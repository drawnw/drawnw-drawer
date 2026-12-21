// Files as text, in and out of the browser: opened files and ZIPs -> entries, and
// entries -> downloads, one by one or in a ZIP.
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/** A file: its path (in a ZIP; else its name) and its text. */
export interface Entry {
  path: string;
  text: string;
}

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

/** The files in a ZIP (folders and hidden files such as `__MACOSX/` left out). */
export function unzip(bytes: Uint8Array): Entry[] {
  return Object.entries(unzipSync(bytes))
    .filter(([path]) => !path.endsWith("/") && !path.split("/").some((p) => p.startsWith(".") || p === "__MACOSX"))
    .map(([path, data]) => ({ path, text: strFromU8(data) }));
}

export function zip(entries: readonly Entry[]): Uint8Array {
  return zipSync(Object.fromEntries(entries.map((e) => [e.path, strToU8(e.text)])));
}

/** The entries of opened files: a ZIP gives the files in it (told by its content, not its name). */
export async function readFiles(files: readonly File[]): Promise<Entry[]> {
  const out: Entry[] = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (isZip(bytes)) out.push(...unzip(bytes));
    else out.push({ path: f.name, text: strFromU8(bytes) });
  }
  return out;
}

function download(name: string, data: BlobPart, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Downloads each entry, one after the other. */
export function downloadEach(entries: readonly Entry[]): void {
  for (const e of entries) download(e.path, e.text, "application/yaml");
}

/** Downloads the entries in one ZIP named `name`. */
export function downloadZip(name: string, entries: readonly Entry[]): void {
  download(name, zip(entries) as Uint8Array<ArrayBuffer>, "application/zip");
}
