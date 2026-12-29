// The lines of kind bus, as drawnw-core finds them (its `taps`): an interface, a segment it names,
// and the host parts of its addresses in that segment's network (spec layout/spec.md §4 bus B-4,
// H-1 to H-3). Read the same way as the checker reads addresses, so lines and W-5 agree. Types only.

export interface Tap {
  /** JSON Pointer to the interface, such as `/devices/0/interfaces/1`. */
  interface: string;
  /** The segment's id. */
  segment: string;
  /** Host parts (`.1`, `::1`) of its addresses in the segment's network: ipv4, then ipv6. Never empty. */
  addresses: string[];
}
