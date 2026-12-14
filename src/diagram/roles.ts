// Symbols of the device icons.
const SYMBOL: Record<string, string> = {
  router: "RT",
  l3switch: "L3",
  l2switch: "L2",
  firewall: "FW",
  loadbalancer: "LB",
  "wireless-controller": "WLC",
  ap: "AP",
  server: "SV",
  client: "PC",
};

/** Roles not in the list, and devices without a role, use the `other` icon (no judgement). */
export function roleSymbol(role?: string): string {
  return (role !== undefined && SYMBOL[role]) || "・・・";
}
