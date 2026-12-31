// Drawing a view: the state -> what is drawn and where. Nothing here changes the
// state. Two steps, as devices are measured in between: plan (rows and columns, port sides), then
// place (coordinates, at the measured sizes).
import { kindOf } from "@/kinds";
import { type Elk, LANE_REM } from "@/layout/frames";
import { autoArrange } from "@/layout/arrange";
import { toCoords } from "@/layout/coords";
import { fromCoords, resolve, visible } from "@/placement";
import type { Key } from "@/shared/board";
import type { Cell, Sizes } from "@/shared/grid";
import type { Plan, Scene } from "@/shared/scene";
import type { Addressing } from "@/shared/taps";
import type { View } from "@/shared/view";
import { predictSides } from "./sides";

/** The ELK the app uses: in a worker. */
export { remoteElk } from "@/layout/remote";

/** A view's "?" / "×" not connected yet (store/session). */
export interface LooseInput {
  keys: readonly Key[];
  areas: Readonly<Record<Key, string>>;
  cells: Readonly<Record<Key, Cell>>;
}

export const NO_LOOSE: LooseInput = { keys: [], areas: {}, cells: {} };

/** Reads the addresses in the facts: memberships and the lines of kind bus (drawnw-core, in its worker; usecase/command). */
export type Addresses = (facts: unknown) => Promise<Addressing>;

/**
 * Rows and columns of everything a view draws; frames without cells are arranged by ELK (spec P-3).
 * It first asks drawnw-core what the addresses say (memberships, the lines of kind bus): the kinds stay synchronous.
 */
export async function planOf(elk: Elk, addresses: Addresses, facts: unknown, view: View, loose: LooseInput = NO_LOOSE): Promise<Plan> {
  const kind = kindOf(view.kind) ?? kindOf("diagram")!;
  const graph = kind.graph(facts, loose, await addresses(facts));
  const board = kind.board(graph);
  const { items, links } = visible(board, view.show);
  const cells = [...view.cells, ...Object.entries(loose.cells).map(([key, cell]) => ({ key, cell }))];
  const { grid, auto } = resolve(board, items, cells);
  const arranged = fromCoords(board, auto, await autoArrange(elk, board, auto, items, links));
  const full = { ...grid, ...arranged };
  return { view: view.id, graph, board, items, links, grid: full, auto, sides: predictSides(graph, board, full, links) };
}

/** The plan placed: coordinates of everything drawn, at the measured sizes (`rem`: the px of 1rem). */
export async function placeOf(elk: Elk, plan: Plan, sizes: Sizes, rem: number): Promise<Scene> {
  const coords = await toCoords(elk, { board: plan.board, grid: plan.grid, drawn: plan.items, links: plan.links, sizes, rem });
  return { ...plan, coords, lanePx: LANE_REM * rem };
}

/** Both steps, at sizes in rem (for what is not shown, e.g. a view being saved). */
export async function sceneOf(elk: Elk, addresses: Addresses, facts: unknown, view: View, loose: LooseInput = NO_LOOSE): Promise<Scene> {
  return placeOf(elk, await planOf(elk, addresses, facts, view, loose), {}, 16);
}
