import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { duplicateView } from "@/usecase/command/views";
import { SegmentList } from "./SegmentLegend";
import { ShowPanel } from "./ShowPanel";
import { toggled, toggledLink, toggledSegment, withFilter } from "./show";
import { ViewTabs } from "./ViewTabs";

const facts = {
  drawnw: "0.3.0",
  network: { id: "n" },
  areas: [{ id: "hq" }],
  devices: [{ id: "rt", role: "router", area: "hq" }],
  segments: [{ id: "v10" }, { id: "v20" }],
};
const view = (id: string, over: Partial<View> = {}): View => ({ id, drawnwLayout: "0.1.0", source: "n.yaml", kind: "diagram", title: id.toUpperCase(), show: {}, cells: [], ...over });
// A server render reads a store's initial state: the tests copy the current one into it.
const html = (el: React.ReactElement) => {
  Object.assign(useWorkspace.getInitialState(), useWorkspace.getState());
  Object.assign(useSession.getInitialState(), useSession.getState());
  return renderToStaticMarkup(el);
};
const count = (s: string, part: string) => s.split(part).length - 1;
/** The tag with the test id. */
const tag = (s: string, id: string) => s.match(new RegExp(`<[^>]*data-testid="${id}"[^>]*>`))?.[0] ?? "";

beforeEach(() => {
  useWorkspace.getState().reset({ text: "", value: facts }, null, [view("a"), view("b", { show: { exclude: { devices: ["rt"] }, links: ["cable"], segments: ["v20"] } })]);
  useSession.getState().clear();
  useSession.getState().setActiveView("b");
});

describe("ViewTabs", () => {
  it("shows a tab per view, the shown one selected, and the editing buttons", () => {
    const s = html(<ViewTabs tab="diagram" editing />);
    expect(count(s, 'role="tab"')).toBe(2);
    expect(s).toMatch(/aria-selected="true"[^>]*data-testid="view-tab-b"/);
    expect(s).toContain('data-testid="view-add"');
    expect(s).not.toContain('data-testid="view-add-bus"');
    expect(s).toContain('data-testid="view-duplicate"');
    expect(s).toContain('data-testid="view-delete"');
  });

  it("only switches when viewing", () => {
    const s = html(<ViewTabs tab="diagram" editing={false} />);
    expect(count(s, 'role="tab"')).toBe(2);
    expect(s).not.toContain("view-add");
    expect(s).not.toContain("view-duplicate");
    expect(s).not.toContain("view-delete");
  });

  it("lists the views of its kind only, adding one of that kind", () => {
    useWorkspace.getState().reset({ text: "", value: facts }, null, [view("a"), view("b", { kind: "bus" }), view("c", { kind: "map" })]);
    const diagrams = html(<ViewTabs tab="diagram" editing />);
    expect(diagrams).toContain('data-testid="view-tab-a"');
    // A kind the drawer does not know is listed with the diagrams.
    expect(diagrams).toContain('data-testid="view-tab-c"');
    expect(diagrams).not.toContain('data-testid="view-tab-b"');
    const buses = html(<ViewTabs tab="bus" editing />);
    expect(count(buses, 'role="tab"')).toBe(1);
    expect(buses).toContain('data-testid="view-tab-b"');
    expect(buses).toContain('data-testid="view-add-bus"');
  });

  it("cannot remove the last view", () => {
    useWorkspace.getState().reset({ text: "", value: facts }, null, [view("a")]);
    useSession.getState().setActiveView("a");
    expect(html(<ViewTabs tab="diagram" editing />)).not.toContain("view-delete");
  });
});

describe("ShowPanel", () => {
  it("shows the view's show, changeable when editing", () => {
    const s = html(<ShowPanel editing />);
    expect(tag(s, "show-exclude-devices-rt")).toContain('checked=""');
    expect(tag(s, "show-link-cable")).toContain('checked=""');
    expect(tag(s, "show-link-wireless")).not.toContain('checked=""');
    expect(s).not.toContain("disabled");
  });

  it("is read only when viewing", () => {
    expect(tag(html(<ShowPanel editing={false} />), "show-link-cable")).toContain('disabled=""');
  });
});

describe("SegmentList", () => {
  it("checks the segments the view draws", () => {
    const s = html(<SegmentList editing />);
    expect(tag(s, "legend-v20")).toContain('checked=""');
    expect(tag(s, "legend-v10")).not.toContain('checked=""');
    expect(tag(html(<SegmentList editing={false} />), "legend-v10")).toContain('disabled=""');
  });

  it("chooses the buses in a bus view: no region colours", () => {
    useWorkspace.getState().reset({ text: "", value: facts }, null, [view("b", { kind: "bus", show: { segments: ["v10"] } })]);
    const s = html(<SegmentList editing />);
    expect(s).toContain("表示するバス");
    expect(tag(s, "legend-v10")).toContain('checked=""');
    expect(s).not.toContain("background:");
  });
});

describe("show", () => {
  it("adds and removes conditions, leaving empty ones out", () => {
    const f = toggled(undefined, "areas", "hq");
    expect(f).toEqual({ areas: ["hq"] });
    expect(toggled(f, "areas", "hq")).toEqual({});
    expect(withFilter({ include: f }, "include", {})).toEqual({});
  });

  it("writes no links for all, and keeps the spec's order", () => {
    expect(toggledLink({}, "wireless")).toEqual({ links: ["cable", "carrier"] });
    expect(toggledLink({ links: ["carrier"] }, "cable")).toEqual({ links: ["cable", "carrier"] });
    expect(toggledLink({ links: ["cable", "carrier"] }, "wireless")).toEqual({});
  });

  it("toggles segments", () => {
    expect(toggledSegment({}, "v10")).toEqual({ segments: ["v10"] });
    expect(toggledSegment({ segments: ["v10"] }, "v10")).toEqual({});
  });

  it("copies a view after it", () => {
    const id = duplicateView("a")!;
    expect(useWorkspace.getState().views.map((v) => v.title)).toEqual(["A", "A 2", "B"]);
    expect(useSession.getState().activeView).toBe(id);
  });
});
