import { expect, it } from "vitest";
import { convexHull, regionAround } from "./hull";

it("finds the convex hull", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 1, y: 1 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
    { x: 1, y: 0 },
  ];
  expect(convexHull(pts)).toEqual([
    { x: 0, y: 0 },
    { x: 2, y: 0 },
    { x: 2, y: 2 },
    { x: 0, y: 2 },
  ]);
  expect(convexHull([{ x: 1, y: 1 }])).toEqual([{ x: 1, y: 1 }]);
});

it("pads the boxes", () => {
  const r = regionAround([{ x: 0, y: 0, width: 10, height: 10 }], 5);
  expect(r).toEqual([
    { x: -5, y: -5 },
    { x: 15, y: -5 },
    { x: 15, y: 15 },
    { x: -5, y: 15 },
  ]);
  const two = regionAround(
    [
      { x: 0, y: 0, width: 10, height: 10 },
      { x: 100, y: 50, width: 10, height: 10 },
    ],
    0,
  );
  expect(two).toHaveLength(6);
});
