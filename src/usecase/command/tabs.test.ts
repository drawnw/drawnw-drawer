import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { useSession } from "@/store/session";
import { useUiStore } from "@/store/ui";
import { useWorkspace } from "@/store/workspace";
import { showDiagram, showTab, showView, startFollowingTabs } from "./tabs";
import { removeView } from "./views";

const view = (id: string, kind = "diagram"): View => ({ id, drawnwLayout: "0.3.0", source: "n.yaml", kind, title: id, show: {}, cells: [] });
const active = () => useSession.getState().activeView;
const tab = () => useUiStore.getState().view;
let stop = () => {};

beforeEach(() => {
  useWorkspace.getState().reset({ text: "", value: {} }, null, [view("a"), view("b", "bus"), view("c", "bus"), view("d")]);
  useSession.getState().clear();
  useSession.getState().setActiveView("a");
  useUiStore.getState().setView("diagram");
  stop = startFollowingTabs();
});
afterEach(() => stop());

describe("the tabs of the kinds", () => {
  it("shows the view of the kind last shown, else its first", () => {
    showTab("bus");
    expect([tab(), active()]).toEqual(["bus", "b"]);
    useSession.getState().setActiveView("c");
    showTab("diagram");
    expect([tab(), active()]).toEqual(["diagram", "a"]);
    showTab("bus");
    expect(active()).toBe("c");
    showTab("yaml");
    expect([tab(), active()]).toEqual(["yaml", "c"]);
  });

  it("is empty with no view of its kind, the view shown staying", () => {
    useWorkspace.getState().reset({ text: "", value: {} }, null, [view("a")]);
    useSession.getState().setActiveView("a");
    showTab("bus");
    expect([tab(), active()]).toEqual(["bus", "a"]);
    // Showing an element goes back to the tab of the view shown.
    showDiagram();
    expect(tab()).toBe("diagram");
  });

  it("follows the view shown (opened, added, undone, …), but not from the YAML tab", () => {
    useSession.getState().setActiveView("b");
    expect(tab()).toBe("bus");
    showTab("yaml");
    useSession.getState().setActiveView("a");
    expect(tab()).toBe("yaml");
    showView("c");
    expect([tab(), active()]).toEqual(["bus", "c"]);
  });

  it("shows the next view of the same kind when one is removed", () => {
    showView("b");
    removeView("b");
    expect([tab(), active()]).toEqual(["bus", "c"]);
    removeView("c");
    // No bus view left: the view next to it, a diagram.
    expect([tab(), active()]).toEqual(["diagram", "d"]);
  });
});
