import { expect, it } from "vitest";
import {
  newTastingConfig,
  publicTastingConfig,
  tastingConfigSchema,
  type TastingState,
} from "../src/lib/tasting";
import { sampleIcon, halloweenIcons } from "../src/lib/sample-icons";
import {
  revealProgress,
  tastingPresentation,
} from "../src/lib/tasting-presentation";
import { presentationPages } from "../src/lib/tasting-results";
function state(): TastingState {
  const c = newTastingConfig("identify");
  c.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    manualReveal: true,
  };
  return {
    id: "test",
    title: "Test",
    code: "TEST",
    status: "revealed",
    mode: "identify",
    revision: 1,
    serverTime: "",
    deadline: null,
    openedAt: null,
    config: publicTastingConfig(c),
    entryCount: 20,
    submittedCount: 20,
    presentationSection: "coffees",
    standings: Array.from({ length: 20 }, (_, i) => ({
      id: `p${i + 1}`,
      name: `Person ${i + 1}`,
      rank: i + 1,
      score: 100 - i,
      elapsedMs: 1000,
      submittedAt: "",
    })),
    summary: {
      submitted: 20,
      ratings: true,
      samples: c.samples.map((s, i) => ({
        id: s.id,
        label: s.label,
        coffee: c.coffees[i],
        correct: 5,
        total: 20,
        attributes: [],
        positive: 10 - i,
        negative: 0,
        net: 10 - i,
      })),
    },
  };
}
it("defaults to three favourite coffees and fifteen contestants without altering old event scores", () => {
  const s = state();
  expect(tastingPresentation(s.config)).toMatchObject({
    favouriteLimit: 3,
    standingsLimit: 15,
  });
  expect(s.standings).toHaveLength(20);
  expect(presentationPages(s.config, "standings")).toBe(1);
});
it("reveals coffee cards in sample order and bounds stale progress", () => {
  const s = state();
  expect(revealProgress(s).visible.size).toBe(0);
  s.presentationStep = 1;
  expect([...revealProgress(s).visible]).toEqual([s.config.samples[0].id]);
  s.presentationStep = 999;
  expect(revealProgress(s).step).toBe(3);
});
it("reveals lower standings together and counts down top places with ties together", () => {
  const s = state();
  s.presentationSection = "standings";
  let r = revealProgress(s);
  expect(r.steps).toBe(3);
  expect(r.visible.size).toBe(12);
  expect(r.visible.has("p16")).toBe(false);
  s.presentationStep = 1;
  r = revealProgress(s);
  expect(r.visible.has("p3")).toBe(true);
  expect(r.visible.has("p2")).toBe(false);
  s.standings[1].rank = 1;
  s.presentationStep = 2;
  r = revealProgress(s);
  expect(r.steps).toBe(2);
  expect(r.visible.has("p1") && r.visible.has("p2")).toBe(true);
});
it("limits favourites and reveals a tied place together without showing hidden coffee names", () => {
  const s = state();
  s.presentationSection = "favourites";
  s.summary!.samples[1].net = 10;
  s.presentationStep = 1;
  let r = revealProgress(s);
  expect(r.steps).toBe(2);
  expect([...r.visible]).toEqual([s.summary!.samples[2].id]);
  s.presentationStep = 2;
  r = revealProgress(s);
  expect(r.visible.size).toBe(3);
});
it("supports immediate reveal mode, zero suspense places and independent disable controls", () => {
  const s = state();
  s.config.presentation!.manualReveal = false;
  expect(revealProgress(s).visible.size).toBe(3);
  s.config.presentation!.manualReveal = true;
  s.config.presentation!.individualReveals = 0;
  s.presentationSection = "standings";
  expect(revealProgress(s).visible.size).toBe(15);
});
it("validates display limits and preserves settings on public config without private keys", () => {
  const c = newTastingConfig();
  c.negativeRatings = false;
  c.participantIcons = true;
  c.sampleIconSet = "halloween";
  c.presentation = {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
    favouriteLimit: 3,
    standingsLimit: 15,
    individualReveals: 3,
    manualReveal: true,
    showDislikes: false,
  };
  expect(tastingConfigSchema.safeParse(c).success).toBe(true);
  expect(publicTastingConfig(c)).toMatchObject({
    negativeRatings: false,
    participantIcons: true,
    sampleIconSet: "halloween",
  });
  c.presentation.standingsLimit = 0;
  expect(tastingConfigSchema.safeParse(c).success).toBe(false);
});
it("keeps thirty locally bundled sample icons unique and independent of coffee answers", () => {
  const c = state().config;
  c.eventTheme = "halloween";
  expect(new Set(halloweenIcons).size).toBe(30);
  expect(sampleIcon("A", c)).toBe("pumpkin-scary");
  expect(sampleIcon("B", c)).toBe("ghost");
  c.sampleIconSet = "none";
  expect(sampleIcon("A", c)).toBeNull();
});
