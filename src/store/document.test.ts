import { beforeEach, describe, expect, it } from "vitest";
import { emptyHints } from "@/layout/hints";
import { emptyDocument } from "@/model/draft";
import { addDevice, addArea } from "@/model/ops";
import { isUnchanged, redo, undo, useDocumentStore } from "./document";

const store = () => useDocumentStore.getState();
const history = () => useDocumentStore.temporal.getState();

const loaded = { drawnw: "0.2.1", network: { id: "n" } };
const source = { name: "n", text: '# c\ndrawnw: "0.2.1"\nnetwork: { id: n }\n', value: loaded, hasComments: true };

beforeEach(() => store().reset(loaded, source));

describe("document store", () => {
  it("applies ops and undoes / redoes them one operation at a time", () => {
    store().apply(addArea(store().document).ops);
    store().apply(addDevice(store().document, "router", "area-1").ops);
    expect(store().document).toMatchObject({ areas: [{ id: "area-1" }], devices: [{ id: "router-1" }] });

    undo();
    expect(store().document).toMatchObject({ areas: [{ id: "area-1" }] });
    expect(store().document).not.toHaveProperty("devices");
    undo();
    expect(store().document).toEqual(loaded);
    redo();
    redo();
    expect(store().document).toMatchObject({ devices: [{ id: "router-1" }] });
  });

  it("records layout changes in the same history", () => {
    store().setLayout({ areas: ["a"], nodes: {} });
    undo();
    expect(store().layout).toEqual(emptyHints());
  });

  it("does not record empty operations", () => {
    store().apply([]);
    expect(history().pastStates).toHaveLength(0);
  });

  it("clears the history on reset", () => {
    store().apply(addArea(store().document).ops);
    store().reset(emptyDocument(), null);
    expect(history().pastStates).toHaveLength(0);
    expect(store().source).toBeNull();
  });

  it("tells whether the content is still what was loaded", () => {
    expect(isUnchanged(store())).toBe(true);
    store().apply(addArea(store().document).ops);
    expect(isUnchanged(store())).toBe(false);
    undo();
    expect(isUnchanged(store())).toBe(true);
    store().setLayout({ areas: ["x"], nodes: {} });
    expect(isUnchanged(store())).toBe(true);
    store().reset(emptyDocument(), null);
    expect(isUnchanged(store())).toBe(false);
  });
});

describe("update", () => {
  it("changes content and hints in one undo step", () => {
    store().update([{ op: "set", pointer: "/network/name", value: "m" }], { areas: ["a"], nodes: {} });
    expect(store().document).toMatchObject({ network: { name: "m" } });
    undo();
    expect(store().document).toEqual(loaded);
    expect(store().layout).toEqual(emptyHints());
  });
});
