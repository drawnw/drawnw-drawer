// What a kind of diagram draws (kinds/), for drawing it (diagram/): frames, nodes and edges
//. Types only.
import type { Placeholder } from "@/model/keys";

export interface AreaFrame {
  key: string;
  /** Index in `areas`, or -1 for the unassigned frame. */
  index: number;
  id?: string;
  label: string;
  /**
   * Key of the frame this one is drawn in (`areas[].parent`). None at the top, and also when the
   * parent is not an area or the parents loop back (R-8, A-1): such an area is drawn at the top.
   */
  parent?: string;
}

export type GraphNode =
  | {
      kind: "device";
      key: string;
      index: number;
      id?: string;
      role?: string;
      label: string;
      parent: string;
      /** Interface ids with a link (the handles). */
      ports: string[];
      /** What each port is labelled with: the interface's `name`, else its id. */
      portLabels: Record<string, string>;
      /** Kind bus: the name of its area, shown under its own (spec §4 bus). */
      area?: string;
      /** Kind diagram: the segments its interfaces belong to, from their addresses (for the regions, S-5). */
      segments?: string[];
    }
  | { kind: "cloud"; key: string; index: number; id?: string; label: string; cloudKind?: string }
  /**
   * Kind bus: a segment, drawn as a bus. `label` is its name, else its id; `detail` its VLAN and
   * network addresses, those written.
   */
  | { kind: "segment"; key: string; index: number; id?: string; label: string; detail: string[] }
  /**
   * "?" and "×" (no connection): one per `{ unknown: true }` / `{ none: true }`
   * endpoint, next to the other end; or one placed from the parts list and not connected yet
   * (`link` -1, not saved).
   */
  | { kind: Placeholder; key: string; link: number; end: number; parent?: string }
  /** The end of a link whose endpoint refers to nothing, or is malformed. */
  | { kind: "missing"; key: string; link: number; end: number; ref?: string; parent?: string };

export interface GraphEdge {
  key: string;
  index: number;
  type?: string;
  source: string;
  target: string;
  /** Interface ids on device ends. */
  sourcePort?: string;
  targetPort?: string;
  /** `links[].label`: the label on the cable. */
  label?: string;
  /**
   * Kind bus: a line from an interface to a bus (type `tap`; `source` the device, `target` the
   * segment), with the interface's addresses in the bus's network, shortened to their host parts
   * (spec §4 bus B-4, H-1 to H-3).
   */
  addresses?: string[];
}

export interface Graph {
  /** Area frames, parents before their children. */
  areas: AreaFrame[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** The type of the lines from interfaces to buses (kind bus). */
export const TAP = "tap";

/** A side of a node, where a port is. */
export type Side = "top" | "bottom" | "left" | "right";
