import { beforeEach, describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { deleteSelected, drawLine, dropPart, placePart, previewPart } from "./actions";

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
    dropPart({ kind: "unknown" }, g, positions, { x: 200, y: 102 }, 16);
    const key = ui().loosePlaceholders[0]!;
    expect(ui().selected).toBe(key);
    expect(ui().looseAreas).toEqual({ [key]: "area-1" });
    expect(ui().looseHints).toEqual({ [key]: { order: 1, layer: 0 } });
    expect(useDocumentStore.getState().layout.nodes).toEqual({ "device:router-1": { order: 0, layer: 0 } });
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 1);

    // A × outside every frame, at the top: the area there gets its row, which is saved.
    dropPart({ kind: "none" }, g, positions, { x: 500, y: 500 }, 16);
    expect(useDocumentStore.getState().layout.nodes["area:area-1"]).toEqual({ order: 0, layer: 0 });
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 2);
    expect(Object.keys(ui().looseAreas)).toEqual([key]);
    // Another there changes nothing saved: no step is added.
    dropPart({ kind: "none" }, g, positions, { x: 500, y: 500 }, 16);
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 2);

    // Connected, it is no longer loose: its area and hints go.
    drawLine(graph(), "device:router-1", key);
    expect(ui().looseAreas).toEqual({});
    expect(Object.keys(ui().looseHints)).not.toContain(key);
  });

  describe("dropping a part from the parts list", () => {
    // area-1 at (0,0) 400 x 200 with router-1 at the left of its only row; area-2 far right.
    const setup = () => {
      placePart({ kind: "area" }, undefined);
      placePart({ kind: "area" }, undefined);
      placePart({ kind: "device", role: "router" }, "area-1");
      const positions = new Map([
        ["area:area-1", { x: 0, y: 0, width: 400, height: 200 }],
        ["area:area-2", { x: 1000, y: 0, width: 400, height: 200 }],
        ["device:router-1", { x: 20, y: 60, width: 96, height: 84 }],
      ]);
      return { g: graph(), positions };
    };

    it("puts a device at the place in the rows where it is dropped, in one step", () => {
      const { g, positions } = setup();
      const before = useDocumentStore.temporal.getState().pastStates.length;
      // Left of router-1, on its row.
      expect(dropPart({ kind: "device", role: "server" }, g, positions, { x: 5, y: 102 }, 16)).toBe("device:server-1");
      expect(doc().devices).toContainEqual({ id: "server-1", area: "area-1", role: "server" });
      expect(useDocumentStore.getState().layout.nodes).toEqual({
        "device:server-1": { order: 0, layer: 0 },
        "device:router-1": { order: 1, layer: 0 },
      });
      expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 1);
      expect(ui().selected).toBe("device:server-1");
    });

    it("puts a part dropped just below a frame (within 2.5rem) in it, on a new row", () => {
      const { g, positions } = setup();
      // 30px below area-1.
      dropPart({ kind: "device", role: "l2switch" }, g, positions, { x: 60, y: 230 }, 16);
      expect(doc().devices).toContainEqual({ id: "l2switch-1", area: "area-1", role: "l2switch" });
      expect(useDocumentStore.getState().layout.nodes["device:l2switch-1"]).toEqual({ order: 1, layer: 1 });
      // Further away: in no area.
      dropPart({ kind: "device", role: "l2switch" }, g, positions, { x: 60, y: 300 }, 16);
      expect(doc().devices).toContainEqual({ id: "l2switch-2", role: "l2switch" });
      const key = dropPart({ kind: "none" }, g, positions, { x: 60, y: 230 }, 16)!;
      expect(ui().looseAreas[key]).toBe("area-1");
    });

    it("previews where a part would go", () => {
      const { g, positions } = setup();
      expect(previewPart({ kind: "unknown" }, g, positions, { x: 200, y: 102 }, 16)).toMatchObject({ frame: "area:area-1", marker: { width: 4 } });
      // Below the row (a new row): a horizontal bar.
      expect(previewPart({ kind: "device", role: "router" }, g, positions, { x: 60, y: 230 }, 16)).toMatchObject({ frame: "area:area-1", marker: { height: 4 } });
      expect(previewPart({ kind: "area" }, g, positions, { x: 1100, y: 100 }, 16)).toEqual({ frame: "area:area-2" });
      expect(previewPart({ kind: "cloud" }, g, positions, { x: 100, y: 100 }, 16)).toEqual({ frame: null });
      expect(doc().devices).toHaveLength(1);
    });
  });

  it("keeps everything where it is when a line is drawn or something is deleted", () => {
    placePart({ kind: "area" }, undefined);
    placePart({ kind: "device", role: "router" }, "area-1");
    placePart({ kind: "device", role: "router" }, "area-1");
    // Side by side, as drawn.
    const positions = new Map([
      ["area:area-1", { x: 0, y: 0, width: 400, height: 200 }],
      ["device:router-1", { x: 20, y: 60, width: 96, height: 84 }],
      ["device:router-2", { x: 160, y: 60, width: 96, height: 84 }],
    ]);
    const before = useDocumentStore.temporal.getState().pastStates.length;
    drawLine(graph(), "device:router-1", "device:router-2", positions);
    expect(doc().links).toHaveLength(1);
    expect(useDocumentStore.getState().layout).toEqual({
      areas: [],
      nodes: { "device:router-1": { order: 0, layer: 0 }, "device:router-2": { order: 1, layer: 0 }, "area:area-1": { order: 0, layer: 0 } },
    });
    // The line and the hints are one step.
    expect(useDocumentStore.temporal.getState().pastStates.length).toBe(before + 1);

    ui().select("device:router-1");
    deleteSelected(graph(), new Map([...positions, ["device:router-2", { x: 20, y: 160, width: 96, height: 84 }]]));
    expect(useDocumentStore.getState().layout.nodes["device:router-2"]).toEqual({ order: 1, layer: 1 });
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
