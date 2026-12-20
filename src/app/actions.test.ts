import { beforeEach, describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { deleteSelected, drawLine, dropLoose, placePart } from "./actions";

const doc = () => useDocumentStore.getState().document as Record<string, unknown>;
const ui = () => useUiStore.getState();
const graph = () => toGraph(doc(), ui().loosePlaceholders, ui().looseAreas);

beforeEach(() => {
  useDocumentStore.getState().reset({ drawnw: "0.2.1", network: { id: "n" } }, null);
  useUiStore.setState({ loosePlaceholders: [], looseAreas: {}, looseHints: {}, selected: null, linkType: "cable", notice: null });
});

describe("actions", () => {
  it("places parts and selects them", () => {
    placePart({ kind: "area" }, undefined);
    placePart({ kind: "device", role: "router" }, "area-1");
    expect(doc()).toMatchObject({ areas: [{ id: "area-1" }], devices: [{ id: "router-1", area: "area-1" }] });
    expect(ui().selected).toBe("device:router-1");
    // An area dropped on another area's frame is in it.
    placePart({ kind: "area" }, "area-1");
    expect((doc().areas as unknown[])[1]).toEqual({ id: "area-2", parent: "area-1" });
  });

  it("connects at once with the chosen link type and provisional interface ids", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "cloud" }, undefined);
    useUiStore.setState({ linkType: "carrier" });
    drawLine(graph(), "device:router-1", "cloud:cloud-1");
    expect(doc().links).toEqual([{ type: "carrier", endpoints: [{ device: "router-1", interface: "if-1" }, { cloud: "cloud-1" }] }]);
    expect(doc().devices).toMatchObject([{ id: "router-1", interfaces: [{ id: "if-1" }] }]);
    drawLine(graph(), "device:router-1", "cloud:cloud-1");
    expect((doc().links as unknown[])[1]).toMatchObject({ endpoints: [{ interface: "if-2" }, { cloud: "cloud-1" }] });
  });

  it("gives the two ends of a line on the same device different ids", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    drawLine(graph(), "device:router-1", "device:router-1");
    expect((doc().links as unknown[])[0]).toMatchObject({
      endpoints: [{ device: "router-1", interface: "if-1" }, { device: "router-1", interface: "if-2" }],
    });
  });

  it("connects a loose ? without asking, and removes it", () => {
    placePart({ kind: "cloud" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    const loose = ui().loosePlaceholders[0]!;
    drawLine(graph(), "cloud:cloud-1", loose);
    expect(doc().links).toEqual([{ type: "cable", endpoints: [{ cloud: "cloud-1" }, { unknown: true }] }]);
    expect(ui().loosePlaceholders).toEqual([]);
  });

  it("drops a ? / × into the frame at the point, keeping its area and hints out of the saved layout", () => {
    placePart({ kind: "area" }, undefined);
    placePart({ kind: "device", role: "router" }, "area-1");
    const g = graph();
    const positions = new Map([
      ["area:area-1", { x: 0, y: 0, width: 400, height: 300 }],
      ["device:router-1", { x: 20, y: 60, width: 96, height: 84 }],
    ]);
    const before = useDocumentStore.temporal.getState().pastStates.length;
    // Right of the router, on its row.
    dropLoose("unknown", g, positions, { x: 200, y: 102 }, 16);
    const key = ui().loosePlaceholders[0]!;
    expect(ui().selected).toBe(key);
    expect(ui().looseAreas).toEqual({ [key]: "area-1" });
    expect(ui().looseHints).toEqual({ [key]: { order: 1, layer: 0 } });
    expect(useDocumentStore.getState().layout.nodes).toEqual({ "device:router-1": { order: 0, layer: 0 } });
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 1);

    // A × outside every frame (at the top, alone): nothing saved changes, so no step is added.
    dropLoose("none", g, positions, { x: 500, y: 500 }, 16);
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 1);
    expect(Object.keys(ui().looseAreas)).toEqual([key]);

    // Connected, it is no longer loose: its area and hints go.
    drawLine(graph(), "device:router-1", key);
    expect(ui().looseAreas).toEqual({});
    expect(Object.keys(ui().looseHints)).not.toContain(key);
  });

  it("connects a loose × as an endpoint with no connection", () => {
    placePart({ kind: "device", role: "l2switch" }, undefined);
    placePart({ kind: "none" }, undefined);
    const loose = ui().loosePlaceholders[0]!;
    expect(loose).toMatch(/^loose:none:/);
    drawLine(graph(), "device:l2switch-1", loose);
    expect(doc().links).toEqual([{ type: "cable", endpoints: [{ device: "l2switch-1", interface: "if-1" }, { none: true }] }]);
    expect(ui().loosePlaceholders).toEqual([]);
    // Drawn from the × to another device, that end is replaced.
    placePart({ kind: "device", role: "server" }, undefined);
    drawLine(graph(), "none:l2switch-1/if-1", "device:server-1");
    expect((doc().links as unknown[])[0]).toMatchObject({ endpoints: [{}, { device: "server-1", interface: "if-1" }] });
  });

  it("replaces a ? on a link with the device it is drawn to", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "device", role: "server" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    drawLine(graph(), "device:router-1", ui().loosePlaceholders[0]!);
    expect(ui().loosePlaceholders).toEqual([]);
    drawLine(graph(), "unknown:router-1/if-1", "device:server-1");
    expect(doc().links).toEqual([{ type: "cable", endpoints: [{ device: "router-1", interface: "if-1" }, { device: "server-1", interface: "if-1" }] }]);
  });

  it("does not connect ends nothing can refer to", () => {
    useDocumentStore.getState().reset({ devices: [{ role: "router" }, { id: "b" }] }, null);
    drawLine(graph(), "device@0", "device:b");
    expect(doc().links).toBeUndefined();
    expect(ui().notice).not.toBeNull();
  });

  it("deletes the selected element; deleting a ? deletes its link", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    drawLine(graph(), "device:router-1", ui().loosePlaceholders[0]!);
    ui().select("unknown:router-1/if-1");
    deleteSelected(graph());
    expect(doc().links).toEqual([]);
    ui().select("device:router-1");
    deleteSelected(graph());
    expect(doc().devices).toEqual([]);
  });
});
