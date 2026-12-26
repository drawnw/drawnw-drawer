import { describe, expect, it } from "vitest";
import { bus } from ".";
import { ipv4Host, ipv6Host } from "./address";

describe("addresses in a network, and their host parts (spec §4 bus B-4, H-1 to H-3)", () => {
  it("drops the octets the network holds whole", () => {
    expect(ipv4Host("10.0.10.1", "10.0.10.0/24")).toBe(".1");
    expect(ipv4Host("10.0.10.1/24", "10.0.10.0/24")).toBe(".1");
    expect(ipv4Host("10.0.10.1", "10.0.0.0/16")).toBe(".10.1");
    expect(ipv4Host("192.168.1.65", "192.168.1.64/26")).toBe(".65");
    expect(ipv4Host("203.0.113.10/30", "203.0.113.8/30")).toBe(".10");
  });

  it("finds no host part for an address outside the network, or one that cannot be read", () => {
    expect(ipv4Host("10.0.20.1/24", "10.0.10.0/24")).toBeUndefined();
    expect(ipv4Host("10.0.10.1", undefined)).toBeUndefined();
    expect(ipv4Host("10.0.10.300", "10.0.10.0/24")).toBeUndefined();
    expect(ipv4Host("10.0.10.1", "10.0.10.0")).toBeUndefined();
  });

  it("writes the address as written when no octet or every octet would be dropped", () => {
    expect(ipv4Host("10.0.10.1", "0.0.0.0/4")).toBe("10.0.10.1");
    expect(ipv4Host("10.0.10.1", "10.0.10.1/32")).toBe("10.0.10.1");
  });

  it("drops the groups of 16 bits the network holds whole, and the zeros they start with", () => {
    expect(ipv6Host("2001:db8:10::1", "2001:db8:10::/64")).toBe("::1");
    expect(ipv6Host("2001:db8:10::a:0:0", "2001:db8:10::/64")).toBe("::a:0:0");
    expect(ipv6Host("2001:db8:10:0:1:2:3:4", "2001:db8:10::/64")).toBe("::1:2:3:4");
    expect(ipv6Host("2001:DB8:10::00AB/64", "2001:db8:10::/64")).toBe("::ab");
    expect(ipv6Host("2001:db8:10::", "2001:db8:10::/64")).toBe("::0");
    expect(ipv6Host("2001:db8:1::1", "2001:db8::/32")).toBe("::1:0:0:0:0:1");
  });

  it("finds no host part for an IPv6 address outside the network, or one that cannot be read", () => {
    expect(ipv6Host("2001:db8:20::1", "2001:db8:10::/64")).toBeUndefined();
    expect(ipv6Host("2001:db8::1::2", "2001:db8::/64")).toBeUndefined();
    expect(ipv6Host("2001:db8:10::1", undefined)).toBeUndefined();
    expect(ipv6Host("::ffff:10.0.0.1", "::/64")).toBeUndefined();
    expect(ipv6Host("2001:db8:10::1", "2001:db8:10::1/128")).toBe("2001:db8:10::1");
  });
});

// As spec layout/reference.md's example, cut down.
const FACTS = {
  areas: [{ id: "hq", name: "本社" }, { id: "hq-1f", name: "本社 1F", parent: "hq" }, { id: "hq-3f", parent: "hq" }],
  devices: [
    { id: "hq-rt01", area: "hq-1f", role: "router", interfaces: [{ id: "wan1", ipv4: "203.0.113.10/30" }, { id: "lan1", name: "LAN1", ipv4: "10.0.10.1/24", ipv6: "2001:db8:10::1", segments: ["hq-staff"] }] },
    { id: "hq-floor01", area: "hq-3f", role: "l2switch", interfaces: [{ id: "port1", segments: ["hq-staff", "hq-guest", "nowhere"] }] },
    { id: "hq-core01", area: "hq-1f", role: "l3switch", interfaces: [{ id: "vlan10", ipv4: "10.0.10.2/24", segments: ["hq-staff"] }, { id: "vlan20", ipv4: "10.0.20.2/24", ipv6: "2001:db8:99::2", segments: ["hq-staff", "hq-guest"] }] },
    { id: "br-rt01", area: "br01", role: "router", interfaces: [{ id: "wan1", ipv4: "198.51.100.20/30" }] },
    { id: "loose", interfaces: [{ id: "e0", ipv4: "10.0.20.9", segments: ["hq-guest"] }] },
  ],
  links: [{ type: "cable", endpoints: [{ device: "hq-rt01", interface: "lan1" }, { device: "hq-floor01", interface: "port1" }] }],
  segments: [
    { id: "hq-staff", areas: ["hq"], name: "社員用", vlan: 10, ipv4: "10.0.10.0/24", ipv6: "2001:db8:10::/64" },
    { id: "hq-guest", areas: ["hq"], ipv4: "10.0.20.0/24" },
  ],
};

describe("kind bus", () => {
  const graph = bus.graph(FACTS, { keys: [], areas: {} });
  const node = (key: string) => graph.nodes.find((n) => n.key === key);

  it("draws segments as buses, with their VLAN and networks", () => {
    expect(node("segment:hq-staff")).toMatchObject({ kind: "segment", label: "社員用", detail: ["VLAN 10", "10.0.10.0/24", "2001:db8:10::/64"] });
    expect(node("segment:hq-guest")).toMatchObject({ label: "hq-guest", detail: ["10.0.20.0/24"] });
  });

  it("gives a device its ports with an address in a segment, and the name of its own area", () => {
    expect(node("device:hq-rt01")).toMatchObject({ ports: ["lan1"], portLabels: { lan1: "LAN1" }, area: "本社 1F" });
    // In segments, but no address: no port.
    expect(node("device:hq-floor01")).toMatchObject({ ports: [], area: "hq-3f" });
    expect(node("device:hq-core01")).toMatchObject({ ports: ["vlan10", "vlan20"] });
    // No area, or one that is not there: none named.
    expect(node("device:br-rt01")).not.toHaveProperty("area");
    expect(node("device:loose")).not.toHaveProperty("area");
  });

  it("draws a line from an interface to a bus it is in only with an address in its network, showing those; not the links", () => {
    expect(graph.edges.map((e) => [e.source, e.sourcePort, e.target, e.addresses])).toEqual([
      ["device:hq-rt01", "lan1", "segment:hq-staff", [".1", "::1"]],
      ["device:hq-core01", "vlan10", "segment:hq-staff", [".2"]],
      // In both, with an address in the guest network only; its IPv6 address is in neither.
      ["device:hq-core01", "vlan20", "segment:hq-guest", [".2"]],
      ["device:loose", "e0", "segment:hq-guest", [".9"]],
    ]);
    expect(graph.edges.every((e) => e.type === "tap")).toBe(true);
  });

  it("puts everything in the top frame, segments first, each bus spanning its devices", () => {
    const b = bus.board(graph);
    expect(b.frames).toEqual([]);
    expect(b.picking).toBe("bus");
    expect(b.items.map((i) => [i.key, i.frame])).toEqual([
      ["segment:hq-staff", null],
      ["segment:hq-guest", null],
      ["device:hq-rt01", null],
      ["device:hq-floor01", null],
      ["device:hq-core01", null],
      ["device:br-rt01", null],
      ["device:loose", null],
    ]);
    expect(b.items[0]!.span).toEqual(["device:hq-rt01", "device:hq-core01"]);
    expect(b.items[2]!.area).toBe("area:hq-1f");
    expect(b.areas).toEqual([{ key: "area:hq", id: "hq", parent: null }, { key: "area:hq-1f", id: "hq-1f", parent: "area:hq" }, { key: "area:hq-3f", id: "hq-3f", parent: "area:hq" }]);
  });

  it("puts the outermost device above its buses, and the devices on them below", () => {
    const { depth } = bus.board(graph);
    expect(depth["device:hq-rt01"]).toBe(0);
    expect(depth["segment:hq-staff"]).toBe(1);
    expect(depth["device:hq-core01"]).toBe(2);
    expect(depth["segment:hq-guest"]).toBe(3);
  });
});
