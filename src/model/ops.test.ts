import { check } from "@drawnw/core";
import { describe, expect, it } from "vitest";
import { applyOps } from "./docop";
import { emptyDocument } from "./draft";
import {
  addCircuit,
  addCloud,
  addDevice,
  addArea,
  connect,
  joinSegment,
  leaveSegment,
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

    const area = addArea(doc);
    step(area.ops);
    const r = addDevice(doc, "router", area.id);
    step(r.ops);
    const s = addDevice(doc, "l3switch", area.id);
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
      drawnw: "0.2.1",
      network: { id: "t" },
      areas: [{ id: "area-1" }],
      devices: [
        { id: "router-1", area: "area-1", role: "router", interfaces: [{ id: "ge0" }, { id: "ge2" }] },
        { id: "l3switch-1", area: "area-1", role: "l3switch", interfaces: [{ id: "ge1" }] },
      ],
      clouds: [{ id: "cloud-1" }],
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
    const doc = { devices: [{ id: "a", interfaces: [{ id: "e0" }] }, { id: "b" }] };
    const out = applyOps(doc, connect(doc, { device: "a", interface: "e0" }, { device: "a", interface: "e1" }, "cable"));
    expect(out).toMatchObject({ devices: [{ interfaces: [{ id: "e0" }, { id: "e1" }] }, { id: "b" }] });
    const self = applyOps(doc, connect(doc, { device: "b", interface: "x" }, { device: "b", interface: "x" }, "cable"));
    expect(self).toMatchObject({ devices: [{}, { interfaces: [{ id: "x" }] }] });
  });

  it("draws links to devices that do not exist, without declaring anything", () => {
    const none = applyOps({}, connect({}, { device: "ghost", interface: "e0" }, { none: true }, "cable"));
    expect(none).toEqual({ links: [{ type: "cable", endpoints: [{ device: "ghost", interface: "e0" }, { none: true }] }] });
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
      devices: [{ id: "a", interfaces: [{ id: "e0" }] }],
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
    const d = { areas: [{ id: "s" }], devices: [{ id: "a", area: "s" }] };
    expect(applyOps(d, removeItem(d, "areas", 0))).toEqual({ areas: [], devices: [{ id: "a", area: "s" }] });
  });
});

describe("renameId", () => {
  const doc = {
    areas: [{ id: "s" }, { id: "t", parent: "s" }],
    devices: [
      { id: "d", area: "s", interfaces: [{ id: "e0", segments: ["g", "h"] }, { id: "e1" }] },
      { id: "x", area: "t" },
    ],
    clouds: [{ id: "c" }],
    circuits: [{ id: "k" }],
    segments: [{ id: "g", areas: ["s", "t"] }, { id: "h", areas: ["t"] }],
    links: [
      { circuit: "k", endpoints: [{ device: "d", interface: "e0" }, { cloud: "c" }] },
      { endpoints: [{ device: "x", interface: "e0" }, { device: "d", interface: "e1" }] },
    ],
  };

  it("renames an area and its references", () => {
    expect(applyOps(doc, renameId(doc, "areas", 0, "S"))).toMatchObject({
      areas: [{ id: "S" }, { id: "t", parent: "S" }],
      devices: [{ area: "S" }, { area: "t" }],
      segments: [{ areas: ["S", "t"] }, { areas: ["t"] }],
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
  it("changes the interface id and the endpoints on that device", () => {
    const doc = {
      devices: [{ id: "a", interfaces: [{ id: "e0" }] }, { id: "b", interfaces: [{ id: "e0" }] }],
      links: [{ endpoints: [{ device: "a", interface: "e0" }, { device: "b", interface: "e0" }] }],
    };
    expect(applyOps(doc, renameInterface(doc, 0, 0, "ge0"))).toEqual({
      devices: [{ id: "a", interfaces: [{ id: "ge0" }] }, { id: "b", interfaces: [{ id: "e0" }] }],
      links: [{ endpoints: [{ device: "a", interface: "ge0" }, { device: "b", interface: "e0" }] }],
    });
  });
});

describe("joinSegment / leaveSegment", () => {
  const doc = {
    devices: [{ id: "d", interfaces: [{ id: "e0", segments: ["g"] }, { id: "e1" }] }, { id: "n" }],
    segments: [{ id: "g", areas: ["s"] }, { id: "h", areas: ["s"] }],
  };
  type Doc = { devices: { interfaces: unknown[] }[] };
  const after = (ops: ReturnType<typeof joinSegment>) => (applyOps(doc, ops) as Doc).devices;

  it("adds a segment to an interface's segments, making the list if it has none", () => {
    expect(after(joinSegment(doc, 0, "e0", "h"))[0]!.interfaces[0]).toEqual({ id: "e0", segments: ["g", "h"] });
    expect(after(joinSegment(doc, 0, "e1", "h"))[0]!.interfaces[1]).toEqual({ id: "e1", segments: ["h"] });
    expect(joinSegment(doc, 0, "e0", "g")).toEqual([]);
  });

  it("sets the interface's address with it", () => {
    expect(after(joinSegment(doc, 0, "e1", "h", { ipv4: "10.0.0.1" }))[0]!.interfaces[1]).toEqual({ id: "e1", ipv4: "10.0.0.1", segments: ["h"] });
    expect(after(joinSegment(doc, 0, "e0", "g", { ipv6: "2001:db8::1" }))[0]!.interfaces[0]).toEqual({ id: "e0", segments: ["g"], ipv6: "2001:db8::1" });
    expect(after(joinSegment(doc, 0, "e9", "g", { ipv4: "10.0.0.9" }))[0]!.interfaces[2]).toEqual({ id: "e9", ipv4: "10.0.0.9", segments: ["g"] });
  });

  it("declares an interface the device does not have yet", () => {
    expect(after(joinSegment(doc, 0, "e9", "g"))[0]!.interfaces[2]).toEqual({ id: "e9", segments: ["g"] });
    expect(after(joinSegment(doc, 1, "e0", "g"))[1]).toEqual({ id: "n", interfaces: [{ id: "e0", segments: ["g"] }] });
  });

  it("takes a segment out of an interface's segments; a list left empty goes", () => {
    const joined = applyOps(doc, joinSegment(doc, 0, "e0", "h"));
    expect((applyOps(joined, leaveSegment(joined, 0, "e0", "g")) as Doc).devices[0]!.interfaces[0]).toEqual({ id: "e0", segments: ["h"] });
    expect(after(leaveSegment(doc, 0, "e0", "g"))[0]!.interfaces[0]).toEqual({ id: "e0" });
    expect(leaveSegment(doc, 0, "e1", "g")).toEqual([]);
  });
});
