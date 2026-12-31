// @drawnw/core resolves to its Node.js build under Vitest, so model code can be tested with the real checker.
import { check, version } from "@drawnw/core";
import { expect, it } from "vitest";

it("loads @drawnw/core", () => {
  expect(version()).toMatch(/^\d+\.\d+\.\d+$/);
  expect(check('drawnw: "0.4.0"\nnetwork: { id: t }\n').ok).toBe(true);
});

it("applies edits through the client, keeping comments", async () => {
  const { coreClient } = await import("./client");
  const src = 'drawnw: "0.4.0"\nnetwork:\n  id: t  # the network\n';
  const r = await coreClient().call("applyEdits", src, [{ op: "set", pointer: "/network/name", value: "本社" }], "ja");
  expect(r).toEqual({
    ok: true,
    src: 'drawnw: "0.4.0"\nnetwork:\n  id: t  # the network\n  name: 本社\n',
    value: { drawnw: "0.4.0", network: { id: "t", name: "本社" } },
    diagnostics: [],
  });
});
