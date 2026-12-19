import { expect, it } from "vitest";
import { readLayoutFile, writeLayoutFile } from "./file";

it("reads hints and ignores anything unusable", () => {
  const text = JSON.stringify({
    drawnwLayout: "0.1",
    areas: ["hq", 3, "br"],
    nodes: { "device:a": { order: 0, layer: 1 }, "device:b": { order: -1, layer: "x" }, "cloud:c": { order: 2 }, bad: 1 },
  });
  expect(readLayoutFile(text)).toEqual({ areas: ["hq", "br"], nodes: { "device:a": { order: 0, layer: 1 }, "cloud:c": { order: 2 } } });
  expect(() => readLayoutFile("[]")).toThrow();
});

it("writes what it reads", () => {
  const hints = { areas: ["a"], nodes: { "device:x": { order: 1 } } };
  expect(readLayoutFile(writeLayoutFile(hints))).toEqual(hints);
});
