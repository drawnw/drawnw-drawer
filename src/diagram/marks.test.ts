import { describe, expect, it } from "vitest";
import type { Diagnostic } from "@/core/protocol";
import { marksOf, targetOf } from "./marks";

const doc = {
  network: { name: "n" },
  sites: [{ id: "s" }],
  devices: [{ id: "d", interfaces: [{ name: "e0" }, { name: "e1" }] }],
  clouds: [{ id: "c" }],
  circuits: [{ id: "k" }],
  links: [
    { circuit: "k", endpoints: [{ device: "d", interface: "e0" }, { cloud: "c" }] },
    { endpoints: [] },
  ],
  segments: [{ id: "g" }],
};

describe("targetOf", () => {
  it.each([
    ["/sites/0", { kind: "node", key: "site:s" }],
    ["/sites/0/name", { kind: "node", key: "site:s" }],
    ["/devices/0", { kind: "node", key: "device:d" }],
    ["/devices/0/site", { kind: "node", key: "device:d" }],
    ["/devices/0/interfaces/1/ipv4", { kind: "port", key: "device:d", port: "e1" }],
    ["/devices/0/interfaces", { kind: "node", key: "device:d" }],
    ["/clouds/0/kind", { kind: "node", key: "cloud:c" }],
    ["/links/1/endpoints/0", { kind: "link", key: "link:1" }],
    ["/circuits/0/provider", { kind: "circuit", index: 0, links: ["link:0"] }],
    ["/segments/0/sites/0", { kind: "segment", index: 0 }],
    ["", { kind: "none" }],
    ["/network/name", { kind: "none" }],
    ["/devices/5", { kind: "none" }],
    ["/devices/x", { kind: "none" }],
  ])("%s", (ptr, expected) => {
    expect(targetOf(doc, ptr)).toEqual(expected);
  });
});

describe("marksOf", () => {
  const diag = (pointer: string, severity: "error" | "warning"): Diagnostic =>
    ({ rule: "X", severity, message: "", pointer }) as unknown as Diagnostic;

  it("lets errors win, and falls back from undrawn ports to their node", () => {
    const m = marksOf(
      doc,
      [
        diag("/devices/0/interfaces/0/ipv4", "warning"),
        diag("/devices/0/interfaces/1/ipv4", "warning"),
        diag("/links/0", "error"),
        diag("/links/0/endpoints", "warning"),
        diag("/circuits/0", "warning"),
        diag("/segments/0", "error"),
      ],
      new Set(["device:d#e0"]),
    );
    expect(m.ports).toEqual(new Map([["device:d#e0", "warning"]]));
    expect(m.elements).toEqual(new Map([["device:d", "warning"], ["link:0", "error"]]));
    expect(m.circuits).toEqual(new Map([[0, "warning"]]));
    expect(m.segments).toEqual(new Map([[0, "error"]]));
  });
});
