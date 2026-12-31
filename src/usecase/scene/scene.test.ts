import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { memberships as coreMemberships, taps as coreTaps } from "@drawnw/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { View } from "@/shared/view";
import { newView } from "@/view/read";
import { planOf, sceneOf } from ".";

const elk = new ELK();
// What drawnw-core reads from the addresses, in this thread (the app asks its worker).
const taps = async (facts: unknown) => ({ memberships: coreMemberships(facts), taps: coreTaps(facts) });
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const reference = (() => {
  const p = parse(readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8"));
  if (!p.ok) throw new Error("reference_example does not parse");
  return p.value;
})();
const view = (over: Partial<View> = {}): View => ({ ...newView("v", "network.drawnw.yaml", "図"), ...over });

describe("planOf", () => {
  it("draws everything of a new view, every frame arranged automatically", async () => {
    const plan = await planOf(elk, taps, reference, view());
    expect(plan.items).toContain("device:hq-rt01");
    expect(plan.items).toContain("cloud:internet");
    expect(plan.auto).toEqual([null, "area:hq", "area:hq-1f", "area:hq-3f", "area:br01"]);
    // The cloud above the areas at the top; the router above the core switch in 1F.
    expect(plan.grid["cloud:internet"]!.row).toBeLessThan(plan.grid["area:hq"]!.row);
    expect(plan.grid["device:hq-rt01"]!.row).toBeLessThan(plan.grid["device:hq-core01"]!.row);
  });

  it("uses the view's cells, and arranges only frames without any", async () => {
    const plan = await planOf(
      elk, taps,
      reference,
      view({ cells: [{ key: "device:hq-core01", cell: { row: 0, column: 0 } }, { key: "device:hq-rt01", cell: { row: 0, column: 1 } }] }),
    );
    expect(plan.grid["device:hq-core01"]).toEqual({ row: 0, column: 0 });
    expect(plan.grid["device:hq-rt01"]).toEqual({ row: 0, column: 1 });
    expect(plan.auto).not.toContain("area:hq-1f");
  });

  it("draws what show picks", async () => {
    const plan = await planOf(elk, taps, reference, view({ show: { include: { areas: ["hq"] } } }));
    expect(plan.items).not.toContain("area:br01");
    expect(plan.items).not.toContain("cloud:internet");
    expect(plan.grid["area:br01"]).toBeUndefined();
  });

  it("puts ports facing each other on one row on the left and right, others on the top and bottom", async () => {
    const side = await planOf(
      elk, taps,
      reference,
      view({ cells: [{ key: "device:hq-rt01", cell: { row: 0, column: 0 } }, { key: "device:hq-core01", cell: { row: 0, column: 1 } }] }),
    );
    expect(side.sides["device:hq-rt01#lan1"]).toBe("right");
    expect(side.sides["device:hq-core01#port1"]).toBe("left");
    const stacked = await planOf(elk, taps, reference, view());
    expect(stacked.sides["device:hq-rt01#lan1"]).toBe("bottom");
    expect(stacked.sides["device:hq-core01#port1"]).toBe("top");
  });

  it("compares ends in different frames by what holds them in their common frame", async () => {
    // The cloud beside the frame of the head office, on the top row: the router faces it sideways.
    const plan = await planOf(
      elk, taps,
      reference,
      view({ cells: [{ key: "area:hq", cell: { row: 0, column: 0 } }, { key: "cloud:internet", cell: { row: 0, column: 1 } }, { key: "area:br01", cell: { row: 1, column: 0 } }] }),
    );
    expect(plan.sides["device:hq-rt01#wan1"]).toBe("right");
    // The branch below: its router is joined at its top.
    expect(plan.sides["device:br-rt01#wan1"]).toBe("top");
  });

  it("places a view's loose ? / × with its cell", async () => {
    const plan = await planOf(elk, taps, reference, view(), { keys: ["loose:none:1"], areas: { "loose:none:1": "br01" }, cells: { "loose:none:1": { row: 4, column: 2 } } });
    expect(plan.items).toContain("loose:none:1");
    expect(plan.grid["loose:none:1"]).toEqual({ row: 4, column: 2 });
  });
});

describe("sceneOf", () => {
  it("gives coordinates to everything drawn, the same each time", async () => {
    const a = await sceneOf(elk, taps, reference, view());
    const b = await sceneOf(elk, taps, reference, view());
    for (const k of a.items) expect(a.coords[k], k).toBeDefined();
    expect(b.coords).toEqual(a.coords);
  });
});

// BUS図の題材 (e2e/fixtures/bus.yaml): the L2 switch is in both segments with no address.
const busFacts = (() => {
  const p = parse(readFileSync(join(import.meta.dirname, "../../../e2e/fixtures/bus.yaml"), "utf8"));
  if (!p.ok) throw new Error("bus.yaml does not parse");
  return p.value;
})();

describe("a bus view (spec §4 bus)", () => {
  const bus = (over: Partial<View> = {}) => view({ kind: "bus", show: { segments: ["hq-staff", "hq-guest"] }, ...over });

  it("draws the buses and the devices with an address on them, arranged automatically: router, bus, switch, bus, server", async () => {
    const plan = await planOf(elk, taps, busFacts, bus());
    expect([...plan.items].sort()).toEqual(["device:hq-core01", "device:hq-rt01", "device:hq-sv01", "segment:hq-guest", "segment:hq-staff"]);
    // Lines only from interfaces with an address in the bus's network (B-4).
    expect([...plan.links].map((k) => plan.graph.edges.find((e) => e.key === k)!).map((e) => `${e.source}#${e.sourcePort}>${e.target}`)).toEqual([
      "device:hq-rt01#lan1>segment:hq-staff",
      "device:hq-core01#vlan10>segment:hq-staff",
      "device:hq-core01#vlan20>segment:hq-guest",
      "device:hq-sv01#eth0>segment:hq-guest",
    ]);
    expect(plan.auto).toEqual([null]);
    const row = (k: string) => plan.grid[k]!.row;
    expect(row("device:hq-rt01")).toBeLessThan(row("segment:hq-staff"));
    expect(row("segment:hq-staff")).toBeLessThan(row("device:hq-core01"));
    expect(row("device:hq-core01")).toBeLessThan(row("segment:hq-guest"));
    expect(row("segment:hq-guest")).toBeLessThan(row("device:hq-sv01"));
  });

  it("puts a port on the side facing its bus", async () => {
    const plan = await planOf(
      elk, taps,
      busFacts,
      bus({
        cells: [
          { key: "device:hq-rt01", cell: { row: 0, column: 0 } },
          { key: "segment:hq-staff", cell: { row: 1, column: 0 } },
          { key: "device:hq-core01", cell: { row: 2, column: 0 } },
          { key: "segment:hq-guest", cell: { row: 3, column: 0 } },
          { key: "device:hq-sv01", cell: { row: 4, column: 0 } },
        ],
      }),
    );
    expect(plan.sides["device:hq-rt01#lan1"]).toBe("bottom");
    expect(plan.sides["device:hq-core01#vlan10"]).toBe("top");
    expect(plan.sides["device:hq-core01#vlan20"]).toBe("bottom");
    expect(plan.sides["device:hq-sv01#eth0"]).toBe("top");
  });

  it("is placed with each bus covering its devices", async () => {
    const scene = await sceneOf(elk, taps, busFacts, bus());
    for (const [bus, devices] of [
      ["segment:hq-staff", ["device:hq-rt01", "device:hq-core01"]],
      ["segment:hq-guest", ["device:hq-core01", "device:hq-sv01"]],
    ] as const) {
      const s = scene.coords[bus]!;
      for (const d of devices) {
        const b = scene.coords[d]!;
        expect(s.x).toBeLessThanOrEqual(b.x);
        expect(s.x + s.width).toBeGreaterThanOrEqual(b.x + b.width);
      }
    }
  });
});
