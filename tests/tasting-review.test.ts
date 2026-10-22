import { describe, expect, it } from "vitest";
import {
  newTastingConfig,
  publicTastingConfig,
  type TastingState,
} from "../src/lib/tasting";
import { questionSet } from "../src/lib/tasting-questions";
import {
  publishedKey,
  questionOutcome,
  sampleReview,
} from "../src/lib/tasting-review";
function fixture(mode: "identify" | "match" = "identify"): TastingState {
  const c = newTastingConfig(mode);
  const now = new Date().toISOString();
  return {
    id: "event",
    title: "Tasting",
    code: "T12345",
    mode,
    config: publicTastingConfig(c),
    status: "revealed",
    revision: 1,
    serverTime: now,
    deadline: now,
    openedAt: now,
    entryCount: 1,
    submittedCount: 1,
    standings: [],
    entry: { id: "p", name: "P", email: "", submittedAt: now, answers: [] },
    reveal: c.samples.map((s) => ({
      sampleId: s.id,
      coffee: c.coffees.find((c) => c.id === s.coffeeId)!,
      country: "231",
      continent: "Africa",
      altitude: "higher",
      answers: { process: "washed", fermentation: "traditional" },
    })),
  };
}
describe("published answer feedback", () => {
  it("counts correct, incorrect and blank attributes without counting unscored notes", () => {
    const s = fixture(),
      id = s.config.samples[0].id;
    s.config.questions = questionSet(s.config).filter((q) =>
      ["process", "fermentation"].includes(q.kind),
    );
    const answer = {
      sampleId: id,
      responses: { process: "washed", fermentation: "advanced" },
    };
    expect(sampleReview(s, id, answer)).toEqual({ correct: 1, total: 2 });
    expect(questionOutcome(s, s.config.questions[0], id, answer)).toBe(
      "correct",
    );
    expect(questionOutcome(s, s.config.questions[1], id, answer)).toBe(
      "incorrect",
    );
    expect(
      questionOutcome(s, s.config.questions[0], id, { sampleId: id }),
    ).toBe("unanswered");
    s.entry!.submittedAt = null;
    expect(sampleReview(s, id, answer)).toEqual({ correct: 0, total: 2 });
  });
  it("does not grade before reveal, even if a cached key exists", () => {
    const s = fixture(),
      q = questionSet(s.config)[0];
    s.status = "closed";
    expect(publishedKey(s, q, s.config.samples[0].id)).toBeUndefined();
    expect(sampleReview(s, s.config.samples[0].id)).toBeUndefined();
  });
  it("grades matching against the published coffee identity", () => {
    const s = fixture("match"),
      sample = s.reveal![0];
    expect(
      sampleReview(s, sample.sampleId, {
        sampleId: sample.sampleId,
        coffeeId: sample.coffee.id,
      }),
    ).toMatchObject({ correct: 1, total: 1, outcome: "correct" });
    expect(
      sampleReview(s, sample.sampleId, {
        sampleId: sample.sampleId,
        coffeeId: "other",
      }),
    ).toMatchObject({ correct: 0, total: 1, outcome: "incorrect" });
    expect(sampleReview(s, sample.sampleId)).toMatchObject({
      correct: 0,
      outcome: "unanswered",
    });
  });
  it("shares accepted-text rules with marking and leaves unscored text alone", () => {
    const s = fixture();
    const q = {
      id: "text",
      kind: "custom" as const,
      label: "Variety",
      enabled: true,
      points: 2,
      input: "text" as const,
      scope: "event" as const,
      marking: "automatic" as const,
      options: [],
    };
    s.eventAnswerKeys = { text: "Gesha\nGeisha" };
    expect(
      questionOutcome(s, q, "event", {
        sampleId: "event",
        responses: { text: "  GEISHA " },
      }),
    ).toBe("correct");
    expect(
      questionOutcome(s, { ...q, marking: "unscored" }, "event", {
        sampleId: "event",
        responses: { text: "Gesha" },
      }),
    ).toBeUndefined();
  });
});
