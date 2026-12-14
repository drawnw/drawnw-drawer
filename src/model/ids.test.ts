import { expect, it } from "vitest";
import { nextId } from "./ids";

it("picks the smallest free number, across all collections", () => {
  const doc = { sites: [{ id: "router-1" }], devices: [{ id: "router-3" }, { id: 5 }] };
  expect(nextId(doc, "router")).toBe("router-2");
  expect(nextId(doc, "site")).toBe("site-1");
  expect(nextId({}, "cloud")).toBe("cloud-1");
});
