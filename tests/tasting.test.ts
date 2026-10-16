import { describe, it, expect } from "vitest";
import {
  coffeeColor,
  newTastingConfig,
  publicTastingConfig,
  tastingConfigSchema,
  tastingScore,
  submissionWarnings,
} from "../src/lib/tasting";
describe("cupping contracts", () => {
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
