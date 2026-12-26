// Whether an interface's address is in its segment, and its host part there, as kind bus writes it
// on the line to the bus (spec layout/spec.md §4 bus, B-4, H-1 to H-3). Pure.

/** The 4 octets of an IPv4 address (a prefix length after it is dropped), or undefined. */
function octets(text: string): number[] | undefined {
  const parts = text.split("/")[0]!.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return undefined;
  return parts.map(Number);
}

/** The 8 groups of an IPv6 address (a prefix length after it is dropped), or undefined. */
function groups(text: string): number[] | undefined {
  const address = text.split("/")[0]!;
  const halves = address.split("::");
  if (halves.length > 2) return undefined;
  const read = (s: string) => (s === "" ? [] : s.split(":"));
  const head = read(halves[0]!);
  const tail = halves.length === 2 ? read(halves[1]!) : [];
  if (![...head, ...tail].every((g) => /^[0-9a-fA-F]{1,4}$/.test(g))) return undefined;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return undefined;
  return [...head, ...Array<string>(missing).fill("0"), ...tail].map((g) => parseInt(g, 16));
}

/** The prefix length of a network in CIDR form, at most `max`, or undefined. */
function prefixOf(network: string, max: number): number | undefined {
  const m = /\/(\d{1,3})$/.exec(network);
  const p = m ? Number(m[1]) : NaN;
  return Number.isInteger(p) && p <= max ? p : undefined;
}

/** Whether the first `bits` bits of two addresses, in units of `width` bits, are the same. */
function samePrefix(a: number[], b: number[], bits: number, width: number): boolean {
  for (let i = 0; i < a.length && bits > 0; i++, bits -= width) {
    const take = Math.min(width, bits);
    const shift = width - take;
    if (a[i]! >> shift !== b[i]! >> shift) return false;
  }
  return true;
}

/**
 * IPv4 (H-1): the octets left after the first ⌊p / 8⌋, after a `.`; as written (H-3) when no octet
 * or every octet would be dropped. Undefined when the address is not in the network (B-4): the
 * segment has none, either cannot be read, or their first p bits differ.
 */
export function ipv4Host(address: string, network: string | undefined): string | undefined {
  const a = octets(address);
  const n = network !== undefined ? octets(network) : undefined;
  const p = network !== undefined ? prefixOf(network, 32) : undefined;
  if (!a || !n || p === undefined || !samePrefix(a, n, p, 8)) return undefined;
  const drop = Math.floor(p / 8);
  if (drop === 0 || drop === 4) return address;
  return `.${a.slice(drop).join(".")}`;
}

/**
 * IPv6 (H-2): the groups left after the first ⌊p / 16⌋, each in lower case without leading zeros,
 * less the groups of 0 they start with (one is kept if all are 0), after `::`. As written, or
 * undefined, as for IPv4.
 */
export function ipv6Host(address: string, network: string | undefined): string | undefined {
  const a = groups(address);
  const n = network !== undefined ? groups(network) : undefined;
  const p = network !== undefined ? prefixOf(network, 128) : undefined;
  if (!a || !n || p === undefined || !samePrefix(a, n, p, 16)) return undefined;
  const drop = Math.floor(p / 16);
  if (drop === 0 || drop === 8) return address;
  const rest = a.slice(drop);
  const first = rest.findIndex((g) => g !== 0);
  const shown = first < 0 ? [0] : rest.slice(first);
  return `::${shown.map((g) => g.toString(16)).join(":")}`;
}
