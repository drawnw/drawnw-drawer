import { beforeEach, describe, expect, it } from "vitest";
import { toGraph } from "@/diagram/graph";
import { useDocumentStore } from "@/store/document";
import { useUiStore } from "@/store/ui";
import { deleteSelected, drawLine, finishLine, placePart } from "./actions";

const doc = () => useDocumentStore.getState().document as Record<string, unknown>;
const ui = () => useUiStore.getState();
const graph = () => toGraph(doc(), ui().looseUnknowns);

beforeEach(() => {
  useDocumentStore.getState().reset({ drawnw: "0.1", network: { name: "n" } }, null);
  useUiStore.setState({ looseUnknowns: [], pendingLink: null, selected: null, linkType: "cable", notice: null });
});

describe("actions", () => {
  it("places parts and selects them", () => {
    placePart({ kind: "site" }, undefined);
    placePart({ kind: "device", role: "router" }, "site-1");
    expect(doc()).toMatchObject({ sites: [{ id: "site-1" }], devices: [{ id: "router-1", site: "site-1" }] });
    expect(ui().selected).toBe("device:router-1");
  });

  it("asks for interface names, then connects with the chosen link type", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "cloud" }, undefined);
    useUiStore.setState({ linkType: "carrier" });
    drawLine(graph(), "device:router-1", "cloud:cloud-1");
    expect(ui().pendingLink?.ends).toEqual([{ device: "router-1", known: [] }, { cloud: "cloud-1" }]);
    finishLine(ui().pendingLink!, ["wan"]);
    expect(doc().links).toEqual([{ type: "carrier", endpoints: [{ device: "router-1", interface: "wan" }, { cloud: "cloud-1" }] }]);
    expect(ui().pendingLink).toBeNull();
  });

  it("connects a loose ? without asking, and removes it", () => {
    placePart({ kind: "cloud" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    const loose = ui().looseUnknowns[0]!;
    drawLine(graph(), "cloud:cloud-1", loose);
    expect(doc().links).toEqual([{ type: "cable", endpoints: [{ cloud: "cloud-1" }, { unknown: true }] }]);
    expect(ui().looseUnknowns).toEqual([]);
  });

  it("replaces a ? on a link with the device it is drawn to", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "device", role: "server" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    drawLine(graph(), "device:router-1", ui().looseUnknowns[0]!);
    finishLine(ui().pendingLink!, ["e0"]);
    drawLine(graph(), "unknown:router-1/e0", "device:server-1");
    expect(ui().pendingLink?.reconnect).toEqual({ link: 0, end: 1 });
    finishLine(ui().pendingLink!, ["eth0"]);
    expect(doc().links).toEqual([{ type: "cable", endpoints: [{ device: "router-1", interface: "e0" }, { device: "server-1", interface: "eth0" }] }]);
  });

  it("does not connect ends nothing can refer to", () => {
    useDocumentStore.getState().reset({ devices: [{ role: "router" }, { id: "b" }] }, null);
    drawLine(graph(), "device@0", "device:b");
    expect(ui().pendingLink).toBeNull();
    expect(ui().notice).not.toBeNull();
  });

  it("deletes the selected element; deleting a ? deletes its link", () => {
    placePart({ kind: "device", role: "router" }, undefined);
    placePart({ kind: "unknown" }, undefined);
    drawLine(graph(), "device:router-1", ui().looseUnknowns[0]!);
    finishLine(ui().pendingLink!, ["e0"]);
    ui().select("unknown:router-1/e0");
    deleteSelected(graph());
    expect(doc().links).toEqual([]);
    ui().select("device:router-1");
    deleteSelected(graph());
    expect(doc().devices).toEqual([]);
  });
});
