// Layout's round trip: rows and columns -> coordinates -> rows and
// columns again, over every drawnw-core test file; and frames arranged automatically get the same
// rows and orders whatever the sizes.
import { parse } from "@drawnw/core";
import ELK from "elkjs/lib/elk.bundled.js";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { kindOf } from "@/kinds";
import { autoArrange } from "@/layout/arrange";
import { toCoords } from "@/layout/coords";
import { fromCoords, resolve, visible } from "@/placement";
import type { Sizes } from "@/shared/grid";

const elk = new ELK();
const FIXTURES = join(process.env.DRAWNW_CORE_DIR ?? join(import.meta.dirname, "../../../../drawnw-core"), "crates/drawnw-check/tests/fixtures");
const files = ["valid", "invalid", "warning"].flatMap((d) =>
  readdirSync(join(FIXTURES, d))
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => `${d}/${f}`),
);

async function arrange(facts: unknown, sizes: (key: string) => Sizes[string] | undefined) {
  const kind = kindOf("diagram")!;
  const board = kind.board(kind.graph(facts, { keys: [], areas: {} }, { memberships: [], taps: [] }));
  const seen = visible(board, {});
  const { grid, auto } = resolve(board, seen.items, []);
  const autoCoords = await autoArrange(elk, board, auto, seen.items, seen.links);
  const full = { ...grid, ...fromCoords(board, auto, autoCoords) };
  const measured: Sizes = {};
  for (const i of board.items) {
    const s = sizes(i.key);
    if (s) measured[i.key] = s;
  }
  const coords = await toCoords(elk, { board, grid: full, drawn: seen.items, links: seen.links, sizes: measured, rem: 16 });
  const frames = [null, ...board.frames.map((f) => f.key)];
  return { full, back: fromCoords(board, frames, coords) };
}

describe("rows and columns -> coordinates -> rows and columns", () => {
  it.each(files)("%s", async (f) => {
    const p = parse(readFileSync(join(FIXTURES, f), "utf8"));
    if (!p.ok) return;
    const { full, back } = await arrange(p.value, () => undefined);
    expect(back).toEqual(full);
  });

  it("holds with devices of different sizes", async () => {
    const p = parse(readFileSync(join(FIXTURES, "valid/reference_example.yaml"), "utf8"));
    if (!p.ok) throw new Error("reference_example does not parse");
    let n = 0;
    const { full, back } = await arrange(p.value, (k) => (k.startsWith("device:") ? { width: 96 + 60 * (n++ % 3), height: 84 + 20 * (n % 2) } : undefined));
    expect(back).toEqual(full);
  });
});
