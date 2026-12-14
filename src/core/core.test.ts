// @drawnw/core resolves to its Node.js build under Vitest, so model code can be tested with the real checker.
import { check, version } from "@drawnw/core";
import { expect, it } from "vitest";

it("loads @drawnw/core", () => {
  expect(version()).toMatch(/^\d+\.\d+\.\d+$/);
  expect(check('drawnw: "0.1"\nnetwork: { name: t }\n').ok).toBe(true);
});
