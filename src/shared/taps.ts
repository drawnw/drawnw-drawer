// What drawnw-core reads from addresses (the same reading as the checker's W-2, W-5 and W-8):
// which segment each interface belongs to (spec drawnw spec.md §7), and the lines of kind bus
// (spec layout/spec.md §4 bus B-4, H-1 to H-3). Types only.

/** Which segment an interface with an address belongs to. */
export interface Membership {
  /** JSON Pointer to the interface, such as `/devices/0/interfaces/1`. */
  interface: string;
  /** The segment it belongs to: the one candidate. Absent with no candidate or several. */
  segment?: string;
  /** The segments whose network holds one of its addresses. */
  candidates: string[];
}

/** A line of kind bus: an interface that belongs to a segment. */
export interface Tap {
  /** JSON Pointer to the interface, such as `/devices/0/interfaces/1`. */
  interface: string;
  /** The segment's id. */
  segment: string;
  /** Host parts (`.1`, `::1`) of its addresses in the segment's network: ipv4, then ipv6. Never empty. */
  addresses: string[];
}

/** What drawnw-core found in the facts' addresses, for drawing them. */
export interface Addressing {
  memberships: readonly Membership[];
  taps: readonly Tap[];
}
