import { describe, expect, it } from "vitest";
import { applyOp, applyOps, parsePointer, pointer } from "./docop";

describe("pointer", () => {
  it("escapes and unescapes ~ and /", () => {
    expect(pointer("a/b", "c~d", 0)).toBe("/a~1b/c~0d/0");
    expect(parsePointer("/a~1b/c~0d/0")).toEqual(["a/b", "c~d", "0"]);
    expect(parsePointer("")).toEqual([]);
    expect(() => parsePointer("a")).toThrow();
  });
});

describe("applyOp", () => {
  const doc = { a: [1, 2, 3], o: { x: 1 } };

  it("does not mutate the input and shares untouched parts", () => {
    const out = applyOp(doc, { op: "set", pointer: "/o/y", value: 2 }) as typeof doc;
    expect(doc).toEqual({ a: [1, 2, 3], o: { x: 1 } });
    expect(out.o).toEqual({ x: 1, y: 2 });
    expect(out.a).toBe(doc.a);
  });

  it("sets array items and object members", () => {
    expect(applyOp(doc, { op: "set", pointer: "/a/1", value: 9 })).toEqual({ a: [1, 9, 3], o: { x: 1 } });
    expect(applyOp(doc, { op: "set", pointer: "/o/x", value: 5 })).toEqual({ a: [1, 2, 3], o: { x: 5 } });
    expect(applyOp(doc, { op: "set", pointer: "", value: 0 })).toBe(0);
  });

  it("inserts at an index or appends with -", () => {
    expect(applyOp(doc, { op: "insert", pointer: "/a/0", value: 0 })).toMatchObject({ a: [0, 1, 2, 3] });
    expect(applyOp(doc, { op: "insert", pointer: "/a/3", value: 4 })).toMatchObject({ a: [1, 2, 3, 4] });
    expect(applyOp(doc, { op: "insert", pointer: "/a/-", value: 4 })).toMatchObject({ a: [1, 2, 3, 4] });
  });

  it("removes array items and object members", () => {
    expect(applyOp(doc, { op: "remove", pointer: "/a/0" })).toMatchObject({ a: [2, 3] });
    expect(applyOp(doc, { op: "remove", pointer: "/o/x" })).toEqual({ a: [1, 2, 3], o: {} });
  });

  it("rejects paths that do not exist", () => {
    expect(() => applyOp(doc, { op: "set", pointer: "/a/3", value: 0 })).toThrow();
    expect(() => applyOp(doc, { op: "set", pointer: "/a/x", value: 0 })).toThrow();
    expect(() => applyOp(doc, { op: "insert", pointer: "/a/4", value: 0 })).toThrow();
    expect(() => applyOp(doc, { op: "remove", pointer: "/o/z" })).toThrow();
    expect(() => applyOp(doc, { op: "set", pointer: "/n/x", value: 0 })).toThrow();
    expect(() => applyOp(doc, { op: "insert", pointer: "/o/x", value: 0 })).toThrow();
    expect(() => applyOp(doc, { op: "set", pointer: "/a/01", value: 0 })).toThrow();
  });

  it("applies ops in order", () => {
    expect(
      applyOps({}, [
        { op: "set", pointer: "/l", value: [] },
        { op: "insert", pointer: "/l/-", value: "a" },
        { op: "insert", pointer: "/l/0", value: "b" },
      ]),
    ).toEqual({ l: ["b", "a"] });
  });
});
