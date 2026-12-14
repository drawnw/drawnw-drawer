// Where a diagnostic is shown: its JSON Pointer → diagram elements.
import type { Diagnostic } from "@/core/protocol";
import { parsePointer } from "@/model/docop";
import { isObject, items } from "@/model/draft";
import { itemKeys, linkKey } from "@/model/keys";

export type Severity = "error" | "warning";

export type Target =
  | { kind: "node"; key: string }
  | { kind: "port"; key: string; port: string }
  | { kind: "link"; key: string }
  | { kind: "circuit"; index: number; links: string[] }
  | { kind: "segment"; index: number }
  /** `/`, `/network…`, or anything that no longer exists: the problems panel only. */
  | { kind: "none" };

const KIND = { sites: "site", devices: "device", clouds: "cloud" } as const;

export function targetOf(doc: unknown, ptr: string): Target {
  let tokens: string[];
  try {
    tokens = parsePointer(ptr);
  } catch {
    return { kind: "none" };
  }
  const [top, idx, field, sub] = tokens;
  const i = Number(idx);
  if (top === undefined || idx === undefined || !Number.isInteger(i) || i < 0 || i >= items(doc, top).length) return { kind: "none" };

  switch (top) {
    case "sites":
    case "devices":
    case "clouds": {
      const key = itemKeys(doc, KIND[top])[i]!;
      if (top === "devices" && field === "interfaces" && sub !== undefined) {
        const iface = (items(doc, "devices")[i] as Record<string, unknown>).interfaces;
        const f = Array.isArray(iface) ? iface[Number(sub)] : undefined;
        if (isObject(f) && typeof f.name === "string") return { kind: "port", key, port: f.name };
      }
      return { kind: "node", key };
    }
    case "links":
      return { kind: "link", key: linkKey(i) };
    case "circuits": {
      const c = items(doc, "circuits")[i];
      const id = isObject(c) ? c.id : undefined;
      const links: string[] = [];
      if (typeof id === "string") {
        items(doc, "links").forEach((l, j) => isObject(l) && l.circuit === id && links.push(linkKey(j)));
      }
      return { kind: "circuit", index: i, links };
    }
    case "segments":
      return { kind: "segment", index: i };
    default:
      return { kind: "none" };
  }
}

/** Severity per diagram element; errors win over warnings. */
export interface Marks {
  /** Node and link keys. */
  elements: Map<string, Severity>;
  /** `<node key>#<interface>` */
  ports: Map<string, Severity>;
  circuits: Map<number, Severity>;
  segments: Map<number, Severity>;
}

export function emptyMarks(): Marks {
  return { elements: new Map(), ports: new Map(), circuits: new Map(), segments: new Map() };
}

function put<K>(map: Map<K, Severity>, key: K, sev: Severity) {
  if (map.get(key) !== "error") map.set(key, sev);
}

/**
 * Marks for the diagnostics. A port mark falls back to its node when the port is not drawn
 * (only interfaces with links are drawn).
 */
export function marksOf(doc: unknown, diagnostics: readonly Diagnostic[], drawnPorts: ReadonlySet<string>): Marks {
  const m = emptyMarks();
  for (const d of diagnostics) {
    const sev: Severity = d.severity === "error" ? "error" : "warning";
    const t = targetOf(doc, d.pointer);
    switch (t.kind) {
      case "node":
      case "link":
        put(m.elements, t.key, sev);
        break;
      case "port":
        if (drawnPorts.has(`${t.key}#${t.port}`)) put(m.ports, `${t.key}#${t.port}`, sev);
        else put(m.elements, t.key, sev);
        break;
      case "circuit":
        put(m.circuits, t.index, sev);
        for (const l of t.links) put(m.elements, l, sev);
        break;
      case "segment":
        put(m.segments, t.index, sev);
        break;
    }
  }
  return m;
}
