import { describe, it, expect } from "vitest";
import { questionSet, ratingTotals } from "../src/lib/tasting-questions";
import {
  coffeeColor,
  newTastingConfig,
  publicTastingConfig,
  tastingConfigSchema,
  tastingScore,
  submissionWarnings,
} from "../src/lib/tasting";
describe("cupping contracts", () => {
  it("uses coffee-specific match points with a default fallback and explicit zero", () => {
    const c = newTastingConfig("match");
    c.points.match = 4;
    c.coffees[0].matchPoints = 9;
    c.coffees[1].matchPoints = 0;
    const answers = c.samples.map((s) => ({
      sampleId: s.id,
      coffeeId: s.coffeeId,
    }));
    expect(tastingScore(c, answers)).toBe(13);
    expect(
      tastingScore(c, [{ ...answers[0], coffeeId: c.coffees[2].id }]),
    ).toBe(0);
    expect(
      publicTastingConfig(c).coffees.find(
        (coffee) => coffee.id === c.coffees[0].id,
      )?.matchPoints,
    ).toBe(9);
  });
  it("awards option overrides only for correct answers and preserves base question points", () => {
    const c = newTastingConfig();
    c.questions = questionSet(c)
      .filter((q) => q.kind === "process")
      .map((q) => ({
        ...q,
        points: 3,
        options: q.options.map((o) => ({
          ...o,
          ...(o.id === "washed"
            ? { points: 7 }
            : o.id === "honey"
              ? { points: 0 }
              : {}),
        })),
      }));
    c.coffees[1].process = "honey";
    c.coffees[2].process = "natural";
    const answers = c.samples.map((s, i) => ({
      sampleId: s.id,
      responses: { process: c.coffees[i].process },
    }));
    expect(tastingScore(c, answers)).toBe(10);
    expect(
      tastingScore(c, [{ ...answers[1], responses: { process: "washed" } }]),
    ).toBe(0);
    c.questions[0].enabled = false;
    expect(tastingScore(c, answers)).toBe(0);
  });
  it("uses option points for event questions once alongside coffee match overrides", () => {
    const c = newTastingConfig("match");
    c.coffees[0].matchPoints = 8;
    c.questions = [
      {
        id: "bonus",
        kind: "custom",
        scope: "event",
        label: "Bonus",
        enabled: true,
        points: 2,
        input: "buttons",
        options: [
          { id: "yes", label: "Yes", points: 9 },
          { id: "no", label: "No" },
        ],
      },
    ];
    c.eventAnswerKeys = { bonus: "yes" };
    expect(
      tastingScore(c, [
        { sampleId: c.samples[0].id, coffeeId: c.coffees[0].id },
        { sampleId: "event", responses: { bonus: "yes" } },
      ]),
    ).toBe(17);
  });
  it("rejects invalid override values while round-tripping valid zero overrides", () => {
    for (const bad of [-1, 1.5, 1001, null, "5"]) {
      const c = newTastingConfig();
      const coffee = { ...c.coffees[0], matchPoints: bad };
      expect(
        tastingConfigSchema.safeParse({
          ...c,
          coffees: [coffee],
          samples: [c.samples[0]],
        }).success,
      ).toBe(false);
      const q = questionSet(c)[0];
      expect(
        tastingConfigSchema.safeParse({
          ...c,
          questions: [
            {
              ...q,
              options: [
                { ...q.options[0], points: bad },
                ...q.options.slice(1),
              ],
            },
          ],
        }).success,
      ).toBe(false);
    }
    const c = newTastingConfig();
    c.coffees[0].matchPoints = 0;
    expect(tastingConfigSchema.parse(c).coffees[0].matchPoints).toBe(0);
  });
  it("assigns stable distinct pastels by reference-list position", () => {
    const config = publicTastingConfig(newTastingConfig("match"));
    const colors = config.coffees.map((coffee) =>
      coffeeColor(coffee.id, config.coffees),
    );
    expect(new Set(colors).size).toBe(config.coffees.length);
    expect(
      coffeeColor(config.coffees[0].id, structuredClone(config.coffees)),
    ).toBe(colors[0]);
  });
  it("keeps blind sample IDs and coffee bank IDs independent", () => {
    const c = newTastingConfig("match");
    expect(tastingConfigSchema.safeParse(c).success).toBe(true);
    const publicConfig = publicTastingConfig(c);
    expect(publicConfig.samples[0]).not.toHaveProperty("coffeeId");
    expect(publicConfig.coffees[0]).not.toHaveProperty("country");
    c.samples[0].id = c.coffees[0].id;
    expect(tastingConfigSchema.safeParse(c).success).toBe(false);
  });
  it("exposes no coffee answer metadata in identification mode", () => {
    const c = newTastingConfig();
    expect(publicTastingConfig(c).coffees).toEqual([]);
  });
  it("scores independent processing axes with fixed points", () => {
    const c = newTastingConfig();
    c.fields = { ...c.fields, origin: "country", altitude: true };
    const s = c.samples[0],
      coffee = c.coffees[0];
    const a = {
      sampleId: s.id,
      process: coffee.process,
      fermentation: coffee.fermentation,
      origin: coffee.country,
      altitude: "higher",
    };
    expect(tastingScore(c, [a])).toBe(4);
    expect(tastingScore(c, [{ ...a, fermentation: "advanced" }])).toBe(3);
  });
  it("permits repeated matching choices but warns before submission", () => {
    const c = newTastingConfig("match");
    const answers = c.samples.map((s) => ({
      sampleId: s.id,
      coffeeId: c.coffees[0].id,
    }));
    expect(
      submissionWarnings(publicTastingConfig(c), answers).duplicates,
    ).toEqual([c.coffees[0].name]);
    expect(tastingScore(c, answers)).toBe(1);
  });
  it("counts missing guesses without making private notes part of answers", () => {
    const c = newTastingConfig();
    expect(submissionWarnings(publicTastingConfig(c), []).missing).toBe(6);
  });
});

describe("extended tasting settings", () => {
  it("scores country and continent independently with per-coffee altitude thresholds", () => {
    const c = newTastingConfig();
    c.questions = questionSet(c).map((q) => ({
      ...q,
      enabled: ["country", "continent", "altitude"].includes(q.kind),
    }));
    c.coffees[0].altitude = 1600;
    c.coffees[0].altitudeThreshold = 1500;
    const a = {
      sampleId: c.samples[0].id,
      responses: {
        country: c.coffees[0].country,
        continent: c.coffees[0].continent,
        altitude: "higher",
      },
    };
    expect(tastingScore(c, [a])).toBe(3);
    c.coffees[0].altitudeThreshold = 1800;
    expect(tastingScore(c, [a])).toBe(2);
  });
  it("keeps saved colours stable after reordering", () => {
    const c = newTastingConfig("match"),
      coffee = c.coffees[0],
      before = coffeeColor(coffee.id, c.coffees);
    expect(coffeeColor(coffee.id, [...c.coffees].reverse())).toBe(before);
  });
  it("does not publish decaf or custom answer keys", () => {
    const c = newTastingConfig("match");
    c.coffees[0].answers = { secret: "right" };
    c.coffees[0].decaf = true;
    const p = publicTastingConfig(c);
    expect(p.coffees.some((c) => "answers" in c || "decaf" in c)).toBe(false);
  });
  it("uses separate positive and negative budgets", () => {
    expect(ratingTotals({ a: 3, b: 3, c: -3, d: -3 })).toEqual({
      positive: 6,
      negative: 6,
    });
  });
  it("scopes a custom question to selected samples", () => {
    const c = newTastingConfig();
    c.questions = [
      {
        id: "custom",
        kind: "custom",
        label: "Guess",
        enabled: true,
        points: 4,
        input: "buttons",
        options: [
          { id: "x", label: "X" },
          { id: "y", label: "Y" },
        ],
        sampleIds: [c.samples[0].id],
      },
    ];
    c.coffees[0].answers = { custom: "x" };
    expect(tastingConfigSchema.safeParse(c).success).toBe(true);
    expect(
      tastingScore(c, [
        { sampleId: c.samples[0].id, responses: { custom: "x" } },
        { sampleId: c.samples[1].id, responses: { custom: "x" } },
      ]),
    ).toBe(4);
  });
  it("keeps matching answers linked after adding and rearranging coffees and samples", () => {
    const c = newTastingConfig("match");
    const answers = c.samples.map((s) => ({
      sampleId: s.id,
      coffeeId: s.coffeeId,
    }));
    const before = tastingScore(c, answers);
    c.coffees.reverse();
    c.samples.reverse().forEach((s, i) => {
      s.label = String(i + 1);
    });
    c.coffees.push({
      ...c.coffees[0],
      id: crypto.randomUUID(),
      name: "Extra reference coffee",
    });
    expect(tastingConfigSchema.safeParse(c).success).toBe(true);
    expect(tastingScore(c, answers)).toBe(before);
  });
  it("keeps renamed/reordered choices linked and rejects a deleted correct choice", () => {
    const c = newTastingConfig();
    const q = {
      id: "custom",
      kind: "custom" as const,
      label: "Variety",
      enabled: true,
      points: 4,
      input: "buttons" as const,
      options: [
        { id: "gesha", label: "Gesha" },
        { id: "bourbon", label: "Bourbon" },
        { id: "caturra", label: "Caturra" },
      ],
    };
    c.questions = [q];
    c.coffees.forEach((coffee) => {
      coffee.answers = { custom: "gesha" };
    });
    const answers = c.samples.map((s) => ({
      sampleId: s.id,
      responses: { custom: "gesha" },
    }));
    q.options.reverse();
    q.options.find((o) => o.id === "gesha")!.label = "Geisha";
    expect(tastingConfigSchema.safeParse(c).success).toBe(true);
    expect(tastingScore(c, answers)).toBe(12);
    q.options = q.options.filter((o) => o.id !== "gesha");
    const validation = tastingConfigSchema.safeParse(c);
    expect(validation.success).toBe(false);
    if (!validation.success)
      expect(
        validation.error.issues.some((i) =>
          i.message.includes("Choose a correct answer"),
        ),
      ).toBe(true);
  });
});

describe("event question blocks", () => {
  function eventConfig() {
    const c = newTastingConfig();
    c.questions = [
      ...questionSet(c).map((q) => ({ ...q, enabled: q.kind === "process" })),
      {
        id: "bonus",
        kind: "custom" as const,
        label: "Bonus",
        scope: "event" as const,
        blockTitle: "Bonus questions",
        afterSample: c.samples[0].id,
        enabled: true,
        points: 7,
        input: "buttons" as const,
        options: [
          { id: "yes", label: "Yes" },
          { id: "no", label: "No" },
        ],
      },
    ];
    c.eventAnswerKeys = { bonus: "yes" };
    return c;
  }
  it("scores the bonus once and keeps sample accuracy independent", () => {
    const c = eventConfig();
    const answers = c.samples.map((s) => ({
      sampleId: s.id,
      responses: {
        process: c.coffees.find((coffee) => coffee.id === s.coffeeId)!.process,
      },
    }));
    expect(tastingScore(c, answers)).toBe(3);
    expect(
      tastingScore(c, [
        ...answers,
        { sampleId: "event", responses: { bonus: "yes" } },
      ]),
    ).toBe(10);
    expect(
      tastingScore(c, [
        ...answers,
        { sampleId: "event", responses: { bonus: "no" } },
      ]),
    ).toBe(3);
    expect(tastingConfigSchema.safeParse(c).success).toBe(true);
  });
  it("never publishes the event answer key and counts missing bonus answers once", () => {
    const c = eventConfig(),
      p = publicTastingConfig(c);
    expect(p).not.toHaveProperty("eventAnswerKeys");
    expect(submissionWarnings(p, []).missing).toBe(4);
    expect(
      submissionWarnings(p, [{ sampleId: "event", responses: { bonus: "no" } }])
        .missing,
    ).toBe(3);
  });
  it("rejects missing keys, per-coffee attributes in event scope and stale positions", () => {
    const c = eventConfig();
    expect(
      tastingConfigSchema.safeParse({ ...c, eventAnswerKeys: {} }).success,
    ).toBe(false);
    const q = c.questions!.at(-1)!;
    for (const change of [
      { kind: "process" },
      { sampleIds: [c.samples[0].id] },
      { afterSample: crypto.randomUUID() },
    ])
      expect(
        tastingConfigSchema.safeParse({
          ...c,
          questions: [{ ...q, ...change }],
        }).success,
      ).toBe(false);
  });
});

describe("stable question blocks and text marking", () => {
  it("upgrades legacy grouping without changing question, sample or answer identities", async () => {
    const { upgradeTastingConfig, questionBlocks } =
      await import("../src/lib/tasting-questions");
    const c = newTastingConfig();
    c.questions = ["one", "two"].map((id) => ({
      id,
      kind: "custom",
      label: id,
      input: "buttons",
      enabled: true,
      points: 1,
      scope: "event",
      blockTitle: "Bonus",
      afterSample: c.samples[0].id,
      options: [
        { id: "x", label: "X" },
        { id: "y", label: "Y" },
      ],
    }));
    c.eventAnswerKeys = { one: "x", two: "y" };
    const next = upgradeTastingConfig(c);
    expect(next.samples).toEqual(c.samples);
    expect(next.eventAnswerKeys).toEqual(c.eventAnswerKeys);
    expect(next.questions!.map((q) => q.id)).toEqual(["one", "two"]);
    expect(next.questionBlocks).toHaveLength(1);
    next.questionBlocks![0].title = "Renamed";
    next.questionBlocks![0].afterSample = "start";
    expect(questionBlocks(next)[0]).toMatchObject({
      title: "Renamed",
      afterSample: "start",
      questions: [{ id: "one" }, { id: "two" }],
    });
    expect(upgradeTastingConfig(next)).toEqual(next);
    expect(tastingConfigSchema.safeParse(next).success).toBe(true);
  });
  it.each(["match", "identify"] as const)(
    "scores accepted text once in %s and never scores optional text",
    (mode) => {
      const c = newTastingConfig(mode);
      c.questionBlocks = [{ id: "bonus", title: "Bonus", afterSample: "end" }];
      c.questions = [
        {
          id: "written",
          kind: "custom",
          label: "Variety",
          input: "text",
          marking: "automatic",
          enabled: true,
          points: 7,
          scope: "event",
          blockId: "bonus",
          options: [],
        },
        {
          id: "feedback",
          kind: "custom",
          label: "Feedback",
          input: "text",
          marking: "unscored",
          enabled: true,
          points: 0,
          scope: "event",
          blockId: "bonus",
          options: [],
        },
      ];
      c.eventAnswerKeys = { written: "Gesha\nGeisha\nHeirloom variety" };
      expect(tastingConfigSchema.safeParse(c).success).toBe(true);
      expect(
        tastingScore(c, [
          {
            sampleId: "event",
            responses: {
              written: "  HEIRLOOM   variety ",
              feedback: "Anything",
            },
          },
        ]),
      ).toBe(7);
      expect(
        tastingScore(c, [
          { sampleId: "event", responses: { written: "Gésha" } },
        ]),
      ).toBe(0);
      expect(
        tastingScore(c, [
          { sampleId: "event", responses: { written: " Ｇｅｓｈａ " } },
        ]),
      ).toBe(7);
      expect(submissionWarnings(publicTastingConfig(c), []).missing).toBe(
        mode === "match" ? 4 : 1,
      );
      expect(publicTastingConfig(c)).not.toHaveProperty("eventAnswerKeys");
      c.questions[1].points = 7;
      expect(tastingConfigSchema.safeParse(c).success).toBe(false);
    },
  );
});
