import { z } from "zod";
import countries from "./country-options.json" with { type: "json" };
import type {
  Coffee,
  PublicTastingConfig,
  TastingAnswer,
  TastingConfig,
} from "./tasting";
const producingCountries = new Set([
  "076",
  "170",
  "231",
  "404",
  "360",
  "704",
  "340",
  "320",
  "604",
  "356",
  "800",
  "484",
  "156",
  "320",
  "188",
  "222",
  "558",
  "591",
  "646",
  "108",
  "834",
  "598",
  "764",
  "418",
  "104",
  "887",
  "218",
  "068",
  "214",
  "332",
  "388",
  "192",
  "178",
  "180",
  "120",
  "384",
  "324",
  "694",
  "768",
  "288",
  "566",
  "608",
  "458",
  "626",
  "036",
  "840",
]);
export const coffeeCountries = countries.filter((c) =>
  producingCountries.has(c.id),
);
export const questionKinds = [
  "process",
  "fermentation",
  "country",
  "continent",
  "altitude",
  "decaf",
  "custom",
] as const;
export const questionSchema = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(questionKinds),
  label: z.string().trim().min(1).max(160),
  enabled: z.boolean(),
  points: z.number().int().min(0).max(1000),
  input: z.enum(["buttons", "select", "text"]),
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        label: z.string().trim().min(1).max(120),
        points: z.number().int().min(0).max(1000).optional(),
      }),
    )
    .max(60),
  sampleIds: z.array(z.string().uuid()).max(30).optional(),
  scope: z.enum(["sample", "event"]).optional(),
  blockId: z.string().min(1).max(100).optional(),
  marking: z.enum(["automatic", "unscored"]).optional(),
  blockTitle: z.string().trim().min(1).max(80).optional(),
  afterSample: z
    .union([z.enum(["start", "end"]), z.string().uuid()])
    .optional(),
});
export type TastingQuestion = z.infer<typeof questionSchema>;
/** Overrides award points only when the chosen option is correct. */
export function questionPoints(q: TastingQuestion, choice?: string) {
  return q.marking === "unscored"
    ? 0
    : q.input === "text"
      ? q.points
      : (q.options.find((o) => o.id === choice)?.points ?? q.points);
}
export const fermentationLabels = {
  traditional: "None / traditional",
  advanced: "Extended / experimental",
};
export function questionSet(
  config: Pick<TastingConfig, "fields" | "points" | "questions">,
): TastingQuestion[] {
  if (config.questions) return config.questions;
  const make = (
    kind: TastingQuestion["kind"],
    label: string,
    enabled: boolean,
    options: { id: string; label: string }[],
    points = 1,
    input: TastingQuestion["input"] = "buttons",
  ): TastingQuestion => ({
    id: kind,
    kind,
    label,
    enabled,
    points,
    input,
    options,
  });
  return [
    make(
      "process",
      "Processing",
      config.fields.process,
      ["washed", "honey", "natural"].map((id) => ({
        id,
        label: id[0].toUpperCase() + id.slice(1),
      })),
      config.points.process,
    ),
    make(
      "fermentation",
      "Fermentation",
      config.fields.fermentation,
      Object.entries(fermentationLabels).map(([id, label]) => ({ id, label })),
      config.points.fermentation,
    ),
    make(
      "country",
      "Origin country",
      config.fields.origin === "country",
      coffeeCountries.map((c) => ({ id: c.id, label: c.name })),
      config.points.origin,
      "select",
    ),
    make(
      "continent",
      "Origin continent",
      config.fields.origin === "continent",
      [
        "Africa",
        "Asia",
        "Europe",
        "North America",
        "South America",
        "Oceania",
      ].map((id) => ({ id, label: id })),
      config.points.origin,
      "select",
    ),
    make(
      "altitude",
      "Altitude",
      config.fields.altitude,
      [
        { id: "higher", label: "At least" },
        { id: "lower", label: "Below" },
      ],
      config.points.altitude,
    ),
    make("decaf", "Decaf?", false, [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ]),
  ];
}
export function sampleQuestions(
  config: PublicTastingConfig | TastingConfig,
  sampleId: string,
) {
  return questionSet(config).filter(
    (q) =>
      q.enabled &&
      q.scope !== "event" &&
      (!q.sampleIds || q.sampleIds.includes(sampleId)),
  );
}
// Reserved answer group in the existing atomic form submission; never a coffee ID.
export const eventResponseId = "event";
export const questionBlockSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(80),
  afterSample: z.union([z.enum(["start", "end"]), z.string().uuid()]),
});
export type QuestionBlock = z.infer<typeof questionBlockSchema>;
export function eventQuestions(config: PublicTastingConfig | TastingConfig) {
  return questionSet(config).filter((q) => q.enabled && q.scope === "event");
}
/** Read old title-based blocks without changing question or sample identities. */
export function blockSettings(config: PublicTastingConfig | TastingConfig) {
  const blocks = [...(config.questionBlocks || [])];
  const questions = questionSet(config).map((q) => {
    if (q.scope !== "event" || q.blockId) return q;
    const title = q.blockTitle || "Bonus questions";
    const afterSample =
      q.afterSample === "start" ||
      config.samples.some((s) => s.id === q.afterSample)
        ? q.afterSample!
        : "end";
    let block = blocks.find(
      (b) => b.title === title && b.afterSample === afterSample,
    );
    if (!block) {
      block = { id: `legacy:${q.id}`, title, afterSample };
      blocks.push(block);
    }
    return { ...q, blockId: block.id };
  });
  return { questionBlocks: blocks, questions };
}
export function upgradeTastingConfig(config: TastingConfig): TastingConfig {
  return { ...config, ...blockSettings(config) };
}
export function questionBlocks(config: PublicTastingConfig | TastingConfig) {
  const normalized = blockSettings(config);
  return normalized.questionBlocks
    .map((b) => ({
      ...b,
      questions: normalized.questions.filter(
        (q) => q.enabled && q.scope === "event" && q.blockId === b.id,
      ),
    }))
    .filter((b) => b.questions.length > 0);
}
export function textMatches(
  value: string | undefined,
  accepted: string | undefined,
) {
  const normalize = (v: string) =>
    v.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return (
    !!value?.trim() &&
    !!accepted
      ?.split("\n")
      .some((key) => key.trim() && normalize(key) === normalize(value))
  );
}
export function isCorrect(
  q: TastingQuestion,
  value: string | undefined,
  key: string | undefined,
) {
  if (q.marking === "unscored") return false;
  return q.input === "text" ? textMatches(value, key) : !!key && value === key;
}
export function questionAnswer(q: TastingQuestion, answer?: TastingAnswer) {
  return (
    answer?.responses?.[q.id] ??
    (q.kind === "country" || q.kind === "continent"
      ? answer?.origin
      : q.kind === "custom" || q.kind === "decaf"
        ? undefined
        : answer?.[q.kind])
  );
}
export function correctAnswer(
  q: TastingQuestion,
  coffee: Coffee,
  threshold: number,
) {
  return q.kind === "custom"
    ? coffee.answers?.[q.id] || ""
    : q.kind === "decaf"
      ? coffee.decaf
        ? "yes"
        : "no"
      : q.kind === "altitude"
        ? coffee.altitude >= (coffee.altitudeThreshold ?? threshold)
          ? "higher"
          : "lower"
        : coffee[q.kind];
}
export function ratingTotals(ratings: Record<string, number>) {
  return {
    positive: Object.values(ratings).reduce((n, v) => n + Math.max(0, v), 0),
    negative: Object.values(ratings).reduce((n, v) => n + Math.max(0, -v), 0),
  };
}
