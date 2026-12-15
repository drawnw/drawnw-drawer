// Provisional IDs for new elements: <prefix>-<n> with the smallest n not in use.
import { arr, COLLECTIONS, isObject, items, str } from "./draft";

/** Every id in the document, across collections (so a new id is never ambiguous). */
export function usedIds(doc: unknown): Set<string> {
  const ids = new Set<string>();
  for (const c of COLLECTIONS) {
    for (const it of items(doc, c)) {
      const id = isObject(it) ? str(it.id) : undefined;
      if (id !== undefined) ids.add(id);
    }
  }
  return ids;
}

export function nextId(doc: unknown, prefix: string): string {
  const used = usedIds(doc);
  for (let n = 1; ; n++) {
    const id = `${prefix}-${n}`;
    if (!used.has(id)) return id;
  }
}

/** Interface names of a device: declared ones and those used by links. */
export function usedInterfaces(doc: unknown, deviceId: string): Set<string> {
  const names = new Set<string>();
  for (const d of items(doc, "devices")) {
    if (!isObject(d) || d.id !== deviceId) continue;
    for (const f of arr(d.interfaces)) {
      const n = isObject(f) ? str(f.name) : undefined;
      if (n !== undefined) names.add(n);
    }
  }
  for (const l of items(doc, "links")) {
    for (const ep of isObject(l) ? arr(l.endpoints) : []) {
      if (isObject(ep) && ep.device === deviceId && typeof ep.interface === "string") names.add(ep.interface);
    }
  }
  return names;
}

/**
 * A provisional interface name for a new line: if-<n> with the smallest n not used on
 * the device, nor in `taken` (names given to other ends of the same line).
 */
export function nextInterface(doc: unknown, deviceId: string, taken: readonly string[] = []): string {
  const used = usedInterfaces(doc, deviceId);
  for (let n = 1; ; n++) {
    const name = `if-${n}`;
    if (!used.has(name) && !taken.includes(name)) return name;
  }
}
