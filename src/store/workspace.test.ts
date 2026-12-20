import { beforeEach, describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { addArea } from "@/model/ops";
import { looseOf, useSession } from "./session";
import { changedViews, factsUnchanged, isDirty, redoStep, undoStep, useWorkspace } from "./workspace";

const ws = () => useWorkspace.getState();
const view = (id: string, title = id): View => ({ id, drawnwLayout: "0.1.0", source: "n.drawnw.yaml", kind: "diagram", title, show: {}, cells: [] });
const facts = { drawnw: "0.2.1", network: { id: "n" } };
const source = { name: "n.drawnw.yaml", text: 'drawnw: "0.2.1"\nnetwork: { id: n }\n', value: facts, hasComments: false };
const withCell = (v: View, key: string): View => ({ ...v, cells: [...v.cells, { key, cell: { row: 0, column: 0 } }] });

beforeEach(() => {
  ws().reset(facts, source, [view("a"), view("b")]);
  useSession.getState().clear();
});

describe("workspace", () => {
  it("changes the facts and the views in one step, and undoes them together", () => {
    ws().change(addArea(ws().facts).ops, (vs) => vs.map((v) => withCell(v, "area:area-1")));
    expect(ws().facts).toMatchObject({ areas: [{ id: "area-1" }] });
    expect(ws().views.map((v) => v.cells.length)).toEqual([1, 1]);
    expect(undoStep()).toEqual(["a", "b"]);
    expect(ws().facts).toEqual(facts);
    expect(ws().views.map((v) => v.cells.length)).toEqual([0, 0]);
    expect(redoStep()).toEqual(["a", "b"]);
  });

  it("tells which views an undone step changed, and none for the facts only", () => {
    ws().change([], (vs) => vs.map((v) => (v.id === "b" ? withCell(v, "device:x") : v)));
    ws().change(addArea(ws().facts).ops);
    expect(undoStep()).toEqual([]);
    expect(undoStep()).toEqual(["b"]);
  });

  it("knows views added or removed", () => {
    const before = [view("a"), view("b")];
    expect(changedViews(before, [before[0]!])).toEqual(["b"]);
    expect(changedViews(before, [...before, view("c")])).toEqual(["c"]);
    expect(changedViews(before, before)).toEqual([]);
  });

  it("starts over with no history", () => {
    ws().change(addArea(ws().facts).ops);
    ws().reset(facts, source, [view("a")]);
    expect(useWorkspace.temporal.getState().pastStates).toHaveLength(0);
  });

  it("knows unsaved changes, and facts still as loaded", () => {
    expect(isDirty(ws())).toBe(false);
    ws().change([], (vs) => vs.map((v) => ({ ...v, title: "x" })));
    expect(isDirty(ws())).toBe(true);
    expect(factsUnchanged(ws())).toBe(true);
    ws().markSaved();
    expect(isDirty(ws())).toBe(false);
    ws().change(addArea(ws().facts).ops);
    expect(factsUnchanged(ws())).toBe(false);
  });
});

describe("session", () => {
  const s = () => useSession.getState();

  it("keeps the loose ? / × of each view apart", () => {
    const k = s().addLoose("a", "unknown", "hq", { row: 1, column: 0 });
    s().addLoose("b", "none");
    expect(looseOf(s(), "a")).toEqual({ keys: [k], areas: { [k]: "hq" }, cells: { [k]: { row: 1, column: 0 } } });
    expect(looseOf(s(), "b").keys).toHaveLength(1);
    expect(looseOf(s(), "c").keys).toEqual([]);
  });

  it("moves, removes, and forgets them with their view", () => {
    const k = s().addLoose("a", "none", "hq");
    s().placeLoose("a", k, undefined, { row: 2, column: 3 });
    expect(looseOf(s(), "a")).toEqual({ keys: [k], areas: {}, cells: { [k]: { row: 2, column: 3 } } });
    s().removeLoose("a", [k]);
    expect(looseOf(s(), "a").keys).toEqual([]);
    s().setActiveView("a");
    s().addLoose("a", "unknown");
    s().forgetView("a");
    expect(s().loose).toEqual({});
    expect(s().activeView).toBeNull();
  });
});
