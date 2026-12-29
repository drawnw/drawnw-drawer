import { beforeEach, describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { looseOf, useSession } from "./session";
import { changedViews, isDirty, redoStep, UNDO_LIMIT, undoStep, useWorkspace } from "./workspace";

const ws = () => useWorkspace.getState();
const view = (id: string, title = id): View => ({ id, drawnwLayout: "0.1.0", source: "n.drawnw.yaml", kind: "diagram", title, show: {}, cells: [] });
const facts = { text: 'drawnw: "0.3.0"\nnetwork: { id: n }\n', value: { drawnw: "0.3.0", network: { id: "n" } } };
// What drawnw-core would return for an edit (the store does not read the text itself).
const withArea = { text: `${facts.text}areas:\n  - id: area-1\n`, value: { ...facts.value, areas: [{ id: "area-1" }] } };
const source = { name: "n.drawnw.yaml" };
const withCell = (v: View, key: string): View => ({ ...v, cells: [...v.cells, { key, cell: { row: 0, column: 0 } }] });

beforeEach(() => {
  ws().reset(facts, source, [view("a"), view("b")]);
  useSession.getState().clear();
});

describe("workspace", () => {
  it("changes the facts (text and value) and the views in one step, and undoes them together", () => {
    ws().update(withArea, (vs) => vs.map((v) => withCell(v, "area:area-1")));
    expect(ws().text).toBe(withArea.text);
    expect(ws().facts).toEqual(withArea.value);
    expect(ws().views.map((v) => v.cells.length)).toEqual([1, 1]);
    expect(undoStep()).toEqual(["a", "b"]);
    expect(ws().text).toBe(facts.text);
    expect(ws().facts).toEqual(facts.value);
    expect(ws().views.map((v) => v.cells.length)).toEqual([0, 0]);
    expect(redoStep()).toEqual(["a", "b"]);
    expect(ws().text).toBe(withArea.text);
  });

  it("tells which views an undone step changed, and none for the facts only", () => {
    ws().update(null, (vs) => vs.map((v) => (v.id === "b" ? withCell(v, "device:x") : v)));
    ws().update(withArea);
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
    ws().update(withArea);
    ws().reset(facts, source, [view("a")]);
    expect(useWorkspace.temporal.getState().pastStates).toHaveLength(0);
  });

  it("keeps the last 100 steps", () => {
    for (let i = 0; i < UNDO_LIMIT + 5; i++) ws().update({ text: `${facts.text}# ${i}\n`, value: facts.value });
    expect(useWorkspace.temporal.getState().pastStates).toHaveLength(UNDO_LIMIT);
  });

  it("knows unsaved changes by the text and the views", () => {
    expect(isDirty(ws())).toBe(false);
    ws().update(null, (vs) => vs.map((v) => ({ ...v, title: "x" })));
    expect(isDirty(ws())).toBe(true);
    ws().markSaved();
    expect(isDirty(ws())).toBe(false);
    // Only a comment changed: the value is the same, the file is not.
    ws().update({ text: `${facts.text}# note\n`, value: facts.value });
    expect(isDirty(ws())).toBe(true);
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
