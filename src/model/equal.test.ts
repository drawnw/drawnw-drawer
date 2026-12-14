import { expect, it } from "vitest";
import { jsonEqual } from "./equal";

it("compares JSON values deeply, ignoring key order", () => {
  expect(jsonEqual({ a: [1, { b: 2 }], c: null }, { c: null, a: [1, { b: 2 }] })).toBe(true);
  expect(jsonEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  expect(jsonEqual([1], { 0: 1 })).toBe(false);
  expect(jsonEqual([1, 2], [2, 1])).toBe(false);
  expect(jsonEqual(null, {})).toBe(false);
  expect(jsonEqual("1", 1)).toBe(false);
});
