import { check } from "@drawnw/core";
import { describe, expect, it } from "vitest";
import { applyOps } from "./docop";
import { emptyDocument } from "./draft";
import {
  addCircuit,
  addCloud,
  addDevice,
  addSite,
  connect,
  reconnect,
  removeItem,
  renameId,
  renameInterface,
  setField,
} from "./ops";

const yaml = (doc: unknown) => JSON.stringify(doc); // JSON is YAML

describe("building a document", () => {
  it("produces a document the checker accepts", () => {
    let doc: unknown = emptyDocument("t");
    const step = (ops: Parameters<typeof applyOps>[1]) => (doc = applyOps(doc, ops));

    const site = addSite(doc);
    step(site.ops);
    const r = addDevice(doc, "router", site.id);
    step(r.ops);
    const s = addDevice(doc, "l3switch", site.id);
    step(s.ops);
    const c = addCloud(doc);
    step(c.ops);
    step(connect(doc, { device: r.id, interface: "ge0" }, { device: s.id, interface: "ge1" }, "cable"));
    step(connect(doc, { device: r.id, interface: "ge2" }, { cloud: c.id }, "carrier"));
    const k = addCircuit(doc);
    step(k.ops);
    step(setField(doc, ["circuits", 0, "provider"], "P"));
    step(setField(doc, ["circuits", 0, "service"], "IP-VPN"));
    step(setField(doc, ["links", 1, "circuit"], k.id));

    expect(doc).toEqual({
      drawnw: "0.1",
      network: { name: "t" },
      sites: [{ id: "site-1", name: "site-1" }],
      devices: [
        { id: "router-1", role: "router", site: "site-1", interfaces: [{ name: "ge0" }, { name: "ge2" }] },
        { id: "l3switch-1", role: "l3switch", site: "site-1", interfaces: [{ name: "ge1" }] },
      ],
      clouds: [{ id: "cloud-1", name: "cloud-1" }],
      circuits: [{ id: "circuit-1", provider: "P", service: "IP-VPN" }],
      links: [
        { type: "cable", endpoints: [{ device: "router-1", interface: "ge0" }, { device: "l3switch-1", interface: "ge1" }] },
        { type: "carrier", endpoints: [{ device: "router-1", interface: "ge2" }, { cloud: "cloud-1" }], circuit: "circuit-1" },
      ],
    });
    expect(check(yaml(doc)).diagnostics).toEqual([]);
  });
});

describe("connect", () => {
  it("declares new interfaces once, and not those already declared", () => {
    const doc = { devices: [{ id: "a", interfaces: [{ name: "e0" }] }, { id: "b" }] };
    const out = applyOps(doc, connect(doc, { device: "a", interface: "e0" }, { device: "a", interface: "e1" }, "cable"));
    expect(out).toMatchObject({ devices: [{ interfaces: [{ name: "e0" }, { name: "e1" }] }, { id: "b" }] });
    const self = applyOps(doc, connect(doc, { device: "b", interface: "x" }, { device: "b", interface: "x" }, "cable"));
    expect(self).toMatchObject({ devices: [{}, { interfaces: [{ name: "x" }] }] });
  });

  it("draws links to devices that do not exist, without declaring anything", () => {
    const out = applyOps({}, connect({}, { device: "ghost", interface: "e0" }, { unknown: true }, "carrier"));
    expect(out).toEqual({
      links: [{ type: "carrier", endpoints: [{ device: "ghost", interface: "e0" }, { unknown: true }] }],
    });
  });
});

describe("reconnect", () => {
  it("replaces a ? with a device and declares the interface", () => {
    const doc = { devices: [{ id: "a" }], links: [{ type: "cable", endpoints: [{ cloud: "c" }, { unknown: true }] }] };
    expect(applyOps(doc, reconnect(doc, 0, 1, { device: "a", interface: "e0" }))).toEqual({
      devices: [{ id: "a", interfaces: [{ name: "e0" }] }],
      links: [{ type: "cable", endpoints: [{ cloud: "c" }, { device: "a", interface: "e0" }] }],
    });
  });
});

describe("removeItem", () => {
  const doc = {
    devices: [{ id: "a" }, { id: "b" }],
    clouds: [{ id: "c" }],
    links: [
      { endpoints: [{ device: "a", interface: "1" }, { device: "b", interface: "1" }] },
      { endpoints: [{ device: "b", interface: "2" }, { cloud: "c" }] },
      { endpoints: [{ device: "a", interface: "2" }, { unknown: true }] },
    ],
  };

  it("removes the links attached to a device or cloud", () => {
    expect(applyOps(doc, removeItem(doc, "devices", 0))).toEqual({
      devices: [{ id: "b" }],
      clouds: [{ id: "c" }],
      links: [doc.links[1]],
    });
    expect(applyOps(doc, removeItem(doc, "clouds", 0))).toMatchObject({ clouds: [], links: [doc.links[0], doc.links[2]] });
  });

  it("keeps links when the id is shared", () => {
    const dup = { ...doc, devices: [{ id: "a" }, { id: "a" }] };
    expect(applyOps(dup, removeItem(dup, "devices", 1))).toMatchObject({ links: doc.links });
  });

  it("leaves other references for the checker", () => {
    const d = { sites: [{ id: "s" }], devices: [{ id: "a", site: "s" }] };
    expect(applyOps(d, removeItem(d, "sites", 0))).toEqual({ sites: [], devices: [{ id: "a", site: "s" }] });
  });
});

describe("renameId", () => {
  const doc = {
    sites: [{ id: "s" }, { id: "t" }],
    devices: [
      { id: "d", site: "s", interfaces: [{ name: "e0", segments: ["g", "h"] }, { name: "e1" }] },
      { id: "x", site: "t" },
    ],
    clouds: [{ id: "c" }],
    circuits: [{ id: "k" }],
    segments: [{ id: "g", sites: ["s", "t"] }, { id: "h", sites: ["t"] }],
    links: [
      { circuit: "k", endpoints: [{ device: "d", interface: "e0" }, { cloud: "c" }] },
      { endpoints: [{ device: "x", interface: "e0" }, { device: "d", interface: "e1" }] },
    ],
  };

  it("renames a site and its references", () => {
    expect(applyOps(doc, renameId(doc, "sites", 0, "S"))).toMatchObject({
      sites: [{ id: "S" }, { id: "t" }],
      devices: [{ site: "S" }, { site: "t" }],
      segments: [{ sites: ["S", "t"] }, { sites: ["t"] }],
    });
  });

  it("renames a device in endpoints", () => {
    expect(applyOps(doc, renameId(doc, "devices", 0, "D"))).toMatchObject({
      links: [
        { endpoints: [{ device: "D" }, { cloud: "c" }] },
        { endpoints: [{ device: "x" }, { device: "D" }] },
      ],
    });
  });

  it("renames a cloud, a circuit and a segment", () => {
    expect(applyOps(doc, renameId(doc, "clouds", 0, "C"))).toMatchObject({ links: [{ endpoints: [{}, { cloud: "C" }] }, {}] });
    expect(applyOps(doc, renameId(doc, "circuits", 0, "K"))).toMatchObject({ links: [{ circuit: "K" }, {}] });
    expect(applyOps(doc, renameId(doc, "segments", 0, "G"))).toMatchObject({
      devices: [{ interfaces: [{ segments: ["G", "h"] }, {}] }, {}],
    });
  });

  it("changes nothing else", () => {
    const out = applyOps(doc, renameId(doc, "devices", 1, "x"));
    expect(out).toEqual(doc);
  });

  it("only renames the item when its id is shared", () => {
    const dup = { ...doc, devices: [doc.devices[0], { ...doc.devices[1], id: "d" }] };
    const out = applyOps(dup, renameId(dup, "devices", 1, "y"));
    expect(out).toMatchObject({ devices: [{ id: "d" }, { id: "y" }], links: doc.links });
  });
});

describe("setField", () => {
  const doc = { devices: [{ id: "d", platform: "x" }] };
  it("sets a value and removes empty ones", () => {
    expect(applyOps(doc, setField(doc, ["devices", 0, "role"], "router"))).toEqual({
      devices: [{ id: "d", platform: "x", role: "router" }],
    });
    expect(applyOps(doc, setField(doc, ["devices", 0, "platform"], ""))).toEqual({ devices: [{ id: "d" }] });
    expect(setField(doc, ["devices", 0, "role"], "")).toEqual([]);
  });
});

describe("renameInterface", () => {
  it("renames the interface and the endpoints on that device", () => {
    const doc = {
      devices: [{ id: "a", interfaces: [{ name: "e0" }] }, { id: "b", interfaces: [{ name: "e0" }] }],
      links: [{ endpoints: [{ device: "a", interface: "e0" }, { device: "b", interface: "e0" }] }],
    };
    expect(applyOps(doc, renameInterface(doc, 0, 0, "ge0"))).toEqual({
      devices: [{ id: "a", interfaces: [{ name: "ge0" }] }, { id: "b", interfaces: [{ name: "e0" }] }],
      links: [{ endpoints: [{ device: "a", interface: "ge0" }, { device: "b", interface: "e0" }] }],
    });
  });
});
