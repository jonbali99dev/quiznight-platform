import { expect, it } from "vitest";
import { quizPollMs, tastingPollMs, stagger } from "../src/lib/request-timing";
it("budgets polling by role and keeps completed tasting phones idle", () => {
  expect(quizPollMs("player", true, false, true)).toBe(5000);
  expect(quizPollMs("player", true, false, false)).toBe(2500);
  expect(quizPollMs("host", true, false, true)).toBe(1000);
  expect(tastingPollMs("player", "open")).toBe(15000);
  expect(tastingPollMs("player", "revealed")).toBeNull();
  expect(tastingPollMs("display", "revealed")).toBe(1000);
  expect([stagger(5000, 0), stagger(5000, 1)]).toEqual([4000, 6000]);
});
