import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createCheckScheduler } from "./scheduler";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("runs once after the content has been still for the delay", async () => {
  const run = vi.fn(async (s: string) => s.length);
  const results: number[] = [];
  const s = createCheckScheduler(run, (r) => results.push(r), () => {});
  s.schedule("a");
  await vi.advanceTimersByTimeAsync(200);
  s.schedule("ab");
  await vi.advanceTimersByTimeAsync(299);
  expect(run).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(run).toHaveBeenCalledExactlyOnceWith("ab");
  expect(results).toEqual([2]);
});

it("drops a result that arrives after newer content was scheduled", async () => {
  let release!: (v: string) => void;
  const run = vi.fn((s: string) => (s === "old" ? new Promise<string>((r) => (release = r)) : Promise.resolve(s)));
  const results: string[] = [];
  const s = createCheckScheduler(run, (r) => results.push(r), () => {});
  s.schedule("old");
  await vi.advanceTimersByTimeAsync(300);
  s.schedule("new");
  release("old");
  await vi.advanceTimersByTimeAsync(300);
  expect(results).toEqual(["new"]);
});

it("reports errors of the latest run, and nothing after dispose", async () => {
  const errors: unknown[] = [];
  const s = createCheckScheduler(() => Promise.reject(new Error("x")), () => {}, (e) => errors.push(e));
  s.schedule("a");
  await vi.advanceTimersByTimeAsync(300);
  expect(errors).toHaveLength(1);
  s.schedule("b");
  s.dispose();
  await vi.advanceTimersByTimeAsync(300);
  expect(errors).toHaveLength(1);
});
