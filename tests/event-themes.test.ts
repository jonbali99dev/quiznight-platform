import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  eventTheme,
  eventThemeProps,
  eventThemes,
  eventThemeIdSchema,
} from "../src/lib/event-themes";
import { chartPalette } from "../src/lib/chart-style";
import {
  accuracyScale,
  orderedSamples,
  rankedCoffees,
} from "../src/lib/tasting-results";
import type { TastingResults } from "../src/lib/tasting";

function luminance(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((n) => parseInt(n, 16) / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
describe("event theme compatibility and legibility", () => {
  it("keeps old and unknown themes standard without inherited property lookup", () => {
    for (const id of [undefined, "future-theme", "constructor", "__proto__"]) {
      expect(eventTheme(id)).toBe(eventThemes.standard);
      expect(eventThemeProps(id)).toEqual({ "data-event-theme": "standard" });
    }
    expect(eventThemeIdSchema.safeParse("next-season").success).toBe(true);
    expect(
      eventThemeIdSchema.safeParse("url(https://example.com)").success,
    ).toBe(false);
  });
  it("has readable semantic text, complete palettes and local passive decorations", () => {
    for (const [id, theme] of Object.entries(eventThemes)) {
      expect(theme.palette).toHaveLength(5);
      for (const colour of [...Object.values(theme.tokens), ...theme.palette])
        expect(colour).toMatch(/^#[0-9a-f]{6}$/i);
      if (id !== "standard") {
        for (const [fg, bg] of [
          ["ink", "paper"],
          ["ink", "surface"],
          ["muted", "surface"],
          ["on-accent", "violet"],
          ["on-soft", "violet-light"],
        ]) {
          const a = luminance(theme.tokens[fg]),
            b = luminance(theme.tokens[bg]);
          expect(
            (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const decoration of theme.decorations) {
        expect(decoration.image).toMatch(/^\/themes\/[a-z0-9/-]+\.svg$/);
        expect(readFileSync(`public${decoration.image}`, "utf8")).not.toMatch(
          /<script|onload|(?:href|url)\s*[=(]\s*["']?https?:|<foreignObject/i,
        );
      }
    }
  });
  it("uses theme chart colours while retaining explicit deck overrides", () => {
    expect(chartPalette({ eventTheme: "halloween" })).toEqual(
      eventThemes.halloween.palette,
    );
    expect(
      chartPalette({
        eventTheme: "halloween",
        chartColors: ["#112233", "bad"],
      })[0],
    ).toBe("#112233");
    expect(
      chartPalette({
        eventTheme: "halloween",
        chartColors: ["#112233", "bad"],
      })[1],
    ).toBe(eventThemes.halloween.palette[1]);
  });
});
const sample = (label: string, net = 0, total = 10) =>
  ({ label, net, total }) as TastingResults["samples"][number];
describe("coffee result comparisons", () => {
  it("orders samples naturally and does not mutate server data", () => {
    const samples = [sample("10"), sample("2"), sample("1")];
    expect(orderedSamples(samples).map((s) => s.label)).toEqual([
      "1",
      "2",
      "10",
    ]);
    expect(samples[0].label).toBe("10");
    expect(
      orderedSamples([sample("AA"), sample("Z"), sample("B")]).map(
        (s) => s.label,
      ),
    ).toEqual(["B", "Z", "AA"]);
  });
  it("ranks net favourites and shares places on ties", () => {
    expect(
      rankedCoffees([
        sample("A", -4),
        sample("B", 6),
        sample("C", 6),
        sample("D", 0),
      ]).map((s) => [s.sample.label, s.rank]),
    ).toEqual([
      ["B", 1],
      ["C", 1],
      ["D", 3],
      ["A", 4],
    ]);
  });
  it("keeps every stack on a shared non-zero count scale including empty rounds", () => {
    for (const total of [0, 1, 2, 6, 15, 25, 99, 1000]) {
      const scale = accuracyScale([sample("A", 0, total)]);
      expect(scale.max).toBeGreaterThanOrEqual(Math.max(1, total));
      expect(scale.ticks.at(-1)).toBe(scale.max);
      expect(scale.ticks.every(Number.isInteger)).toBe(true);
      expect(scale.ticks.length).toBeGreaterThan(1);
      expect(scale.ticks.length).toBeLessThanOrEqual(6);
    }
  });
});
