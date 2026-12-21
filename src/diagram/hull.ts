// Segment regions: the convex hull around the member nodes' padded boxes.
import type { Box } from "@/shared/grid";

export interface Point {
  x: number;
  y: number;
}

/** Convex hull (Andrew's monotone chain), counter-clockwise, without collinear points. */
export function convexHull(points: readonly Point[]): Point[] {
  const ps = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (ps.length <= 2) return ps;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(ps), ...half([...ps].reverse())];
}

/** The region around boxes, `padding` away from each of them. */
export function regionAround(boxes: readonly Box[], padding: number): Point[] {
  return convexHull(
    boxes.flatMap((b) => [
      { x: b.x - padding, y: b.y - padding },
      { x: b.x + b.width + padding, y: b.y - padding },
      { x: b.x + b.width + padding, y: b.y + b.height + padding },
      { x: b.x - padding, y: b.y + b.height + padding },
    ]),
  );
}
