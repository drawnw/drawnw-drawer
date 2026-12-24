// Cells of a view file (spec layout/reference.md "cell") <-> keys of diagram elements.
// Inside the drawer, elements are known by their key only; the file's form is used when
// reading and writing.
import type { Key } from "@/shared/board";
import { isObject, items, str } from "@/model/draft";
import { placeholderKeys, readEndpoint } from "@/model/keys";

/** How a cell names its element, as in the file. */
export type CellRef =
  | { area: string }
  | { device: string }
  | { cloud: string }
  | { segment: string }
  | { unknown: { device: string; interface: string } }
  | { none: { device: string; interface: string } };

const NAMED = ["area", "device", "cloud", "segment"] as const;
const ENDS = ["unknown", "none"] as const;

/** The key a cell names, or undefined if it names nothing readable. */
export function keyOfRef(cell: unknown): Key | undefined {
  if (!isObject(cell)) return undefined;
  for (const kind of NAMED) {
    const id = str(cell[kind]);
    if (id !== undefined) return `${kind}:${id}`;
  }
  for (const kind of ENDS) {
    const other = cell[kind];
    if (!isObject(other)) continue;
    const device = str(other.device);
    const iface = str(other.interface);
    if (device !== undefined && iface !== undefined) return `${kind}:${device}/${iface}`;
  }
  return undefined;
}

/**
 * How to name `key` in a file, or undefined if it cannot be named (an element without an id,
 * a "?" or "×" that no link has). A "?" / "×" is named by the other end of its link, found in
 * `facts`: its key alone is ambiguous when a device id has a `/`.
 */
export function refOfKey(key: Key, facts: unknown): CellRef | undefined {
  for (const kind of NAMED) {
    if (key.startsWith(`${kind}:`)) return { [kind]: key.slice(kind.length + 1) } as CellRef;
  }
  for (const kind of ENDS) {
    if (!key.startsWith(`${kind}:`)) continue;
    for (const [at, k] of placeholderKeys(facts)) {
      if (k !== key) continue;
      const [link, end] = at.split("/").map(Number) as [number, number];
      const link0 = items(facts, "links")[link];
      const eps = isObject(link0) && Array.isArray(link0.endpoints) ? link0.endpoints : [];
      const other = readEndpoint(eps[1 - end]);
      if (other.kind === "device") return { [kind]: { device: other.device, interface: other.interface } } as CellRef;
    }
  }
  return undefined;
}
