// What drawnw-core reads from the addresses (the same reading as the checker's W-2, W-5 and W-8):
// which segment each interface belongs to, and the lines of kind bus.
import { coreClient } from "@/core/client";
import type { Membership } from "@/shared/taps";
import type { Addresses } from "../scene";

/** Memberships and the lines of kind bus in the facts, read in the core worker. */
export const coreAddresses: Addresses = async (facts) => {
  const [memberships, taps] = await Promise.all([coreClient().call("memberships", facts), coreClient().call("taps", facts)]);
  return { memberships, taps };
};

/** Which segment each interface with an address belongs to, read in the core worker. */
export const coreMemberships = (facts: unknown): Promise<Membership[]> => coreClient().call("memberships", facts);
