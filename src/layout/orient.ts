// Which end of a link goes above the other. ELK puts the source of an edge above its
// target, so edges are given to it pointing away from the outside world: clouds first, then the
// devices linked to them, and so on. The order the endpoints are written in does not matter.

export { distances } from "@/kinds/diagram/depth";

/**
 * Orders the two ends of an edge for ELK, upper end first: by layer hints when both have one
 * (ELK cannot point an edge from a later partition to an earlier one), else by distance; as
 * written on a tie.
 */
export function downward(
  a: string,
  b: string,
  dist: ReadonlyMap<string, number>,
  layer: (key: string) => number | undefined,
): [string, string] {
  const la = layer(a);
  const lb = layer(b);
  if (la !== undefined && lb !== undefined && la !== lb) return la < lb ? [a, b] : [b, a];
  return (dist.get(b) ?? 0) < (dist.get(a) ?? 0) ? [b, a] : [a, b];
}
