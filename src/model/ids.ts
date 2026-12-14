// Provisional IDs for new elements: <prefix>-<n> with the smallest n not in use.
import { COLLECTIONS, isObject, items, str } from "./draft";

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
