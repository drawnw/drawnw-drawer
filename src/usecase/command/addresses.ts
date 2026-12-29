// Addresses as drawnw-core reads them (the same reading as the checker's W-2 and W-5): the lines
// of kind bus, and whether an address is in a segment's networks.
import { coreClient } from "@/core/client";
import type { Taps } from "../scene";

/** The lines of kind bus in the facts, found in the core worker. */
export const coreTaps: Taps = (facts) => coreClient().call("taps", facts);

/** Whether `address` is in one of `networks` (spec §4 bus B-4): a line to the bus is drawn for it. */
export async function inNetworks(address: string, networks: { ipv4?: string; ipv6?: string }): Promise<boolean> {
  for (const family of ["ipv4", "ipv6"] as const) {
    const network = networks[family];
    if (network !== undefined && (await coreClient().call("hostPart", address, network, family)) !== undefined) return true;
  }
  return false;
}
