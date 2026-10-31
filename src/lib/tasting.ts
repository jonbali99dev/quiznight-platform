import { z } from "zod";
import type { Standing } from "./model";
import { eventThemeIdSchema } from "./event-themes";
import {
  questionSchema,
  questionBlockSchema,
  isCorrect,
  sampleQuestions,
  questionAnswer,
  correctAnswer,
  eventQuestions,
  eventResponseId,
  questionPoints,
} from "./tasting-questions";
export const processes = ["washed", "honey", "natural"] as const;
export const fermentations = ["traditional", "advanced"] as const;
export const continents = [
  "Africa",
  "Asia",
  "Europe",
  "North America",
  "South America",
  "Oceania",
] as const;
export const tastingFieldsSchema = z.object({
  process: z.boolean(),
  fermentation: z.boolean(),
  origin: z.enum(["none", "country", "continent"]),
  altitude: z.boolean(),
  altitudeThreshold: z.number().int().min(0).max(6000),
});
export const tastingPointsSchema = z.object({
  process: z.number().int().min(0).max(1000),
  fermentation: z.number().int().min(0).max(1000),
  origin: z.number().int().min(0).max(1000),
  altitude: z.number().int().min(0).max(1000),
  match: z.number().int().min(0).max(1000),
});
export const coffeeSchema = z.object({
  id: z.string().uuid(),
  matchPoints: z.number().int().min(0).max(1000).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  originCode: z.string().max(12).optional(),
  altitudeThreshold: z.number().int().min(0).max(6000).optional(),
  decaf: z.boolean().optional(),
  answers: z.record(z.string(), z.string().max(80)).optional(),
  name: z.string().trim().min(1).max(160),
  roaster: z.string().max(120),
  origin: z.string().max(240),
  country: z.string().regex(/^\d{3}$/),
  continent: z.enum(continents),
  process: z.enum(processes),
  processingDescription: z.string().max(400).optional(),
  fermentation: z.enum(fermentations),
  altitude: z.number().int().min(0).max(6000),
  varietal: z.string().max(240),
  notes: z.string().max(1000),
});
export const tastingConfigSchema = z
  .object({
    eventTheme: eventThemeIdSchema.optional(),
    questions: z.array(questionSchema).max(20).optional(),
    questionBlocks: z.array(questionBlockSchema).max(20).optional(),
    personalNotes: z.boolean().optional(),
    ratings: z.boolean().optional(),
    negativeRatings: z.boolean().optional(),
    sampleIconSet: z.enum(["none", "halloween"]).optional(),
    participantIcons: z.boolean().optional(),
    eventAnswerKeys: z
      .record(z.string().min(1).max(80), z.string().max(2000))
      .optional(),
    choiceDetails: z
      .object({
        roaster: z.boolean(),
        name: z.boolean(),
        origin: z.boolean(),
        process: z.boolean(),
      })
      .optional(),
    presentation: z
      .object({
        partnerLogos: z
          .array(
            z.object({
              name: z.string().trim().min(1).max(60),
              url: z.url().startsWith("https://").max(500),
            }),
          )
          .max(4)
          .optional(),
        intro: z.string().max(2000),
        cardLayout: z.enum(["fit", "paged"]).optional(),
        cardsPerPage: z
          .union([z.literal(4), z.literal(6), z.literal(9)])
          .optional(),
        footer: z.string().max(300).optional(),
        favouriteLimit: z.number().int().min(1).max(30).optional(),
        standingsLimit: z.number().int().min(1).max(50).optional(),
        individualReveals: z.number().int().min(0).max(15).optional(),
        manualReveal: z.boolean().optional(),
        showDislikes: z.boolean().optional(),
        showJoin: z.boolean(),
        showProgress: z.boolean(),
        showCoffees: z.boolean(),
        showFavourites: z.boolean(),
        showStandings: z.boolean(),
      })
      .optional(),
    mode: z.enum(["identify", "match"]),
    durationMinutes: z.number().int().min(5).max(180),
    labelStyle: z.enum(["letters", "numbers"]),
    instructions: z.string().max(3000),
    fields: tastingFieldsSchema,
    points: tastingPointsSchema,
    coffees: z.array(coffeeSchema).min(1).max(30),
    samples: z
      .array(
        z.object({
          id: z.string().uuid(),
          label: z
            .string()
            .trim()
            .min(1)
            .max(3)
            .regex(/^[A-Za-z0-9]+$/),
          coffeeId: z.string().uuid(),
        }),
      )
      .min(1)
      .max(30),
  })
  .superRefine((v, ctx) => {
    if (
      Object.entries(v.eventAnswerKeys || {}).some(
        ([id]) => !v.questions?.some((q) => q.id === id && q.scope === "event"),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Use answer keys for event questions only",
      });
    if (v.questionBlocks) {
      if (
        new Set(v.questionBlocks.map((b) => b.id)).size !==
          v.questionBlocks.length ||
        v.questionBlocks.some(
          (b) =>
            !["start", "end", ...v.samples.map((s) => s.id)].includes(
              b.afterSample,
            ),
        )
      )
        ctx.addIssue({
          code: "custom",
          message: "Choose unique blocks with available positions",
        });
    }
    if (v.questions) {
      if (new Set(v.questions.map((q) => q.id)).size !== v.questions.length)
        ctx.addIssue({ code: "custom", message: "Use unique question IDs" });
      if (v.mode === "identify" && !v.questions.some((q) => q.enabled))
        ctx.addIssue({
          code: "custom",
          message: "Enable at least one question",
        });
      for (const q of v.questions) {
        if (
          q.blockId &&
          (q.scope !== "event" ||
            !v.questionBlocks?.some((b) => b.id === q.blockId))
        )
          ctx.addIssue({
            code: "custom",
            message: "Choose an available question block",
          });
        if (q.marking && q.input !== "text")
          ctx.addIssue({
            code: "custom",
            message: "Marking modes apply to written questions",
          });
        if (
          q.input === "text" &&
          (q.scope !== "event" ||
            q.kind !== "custom" ||
            !q.marking ||
            (q.marking === "unscored" && q.points !== 0))
        )
          ctx.addIssue({
            code: "custom",
            message: "Choose automatic or unscored text for an event block",
          });
        if (q.scope === "event") {
          if (
            q.kind !== "custom" ||
            q.sampleIds ||
            (q.afterSample &&
              !["start", "end", ...v.samples.map((s) => s.id)].includes(
                q.afterSample,
              ))
          )
            ctx.addIssue({
              code: "custom",
              message: "Choose a valid position for this event question",
            });
          if (
            q.enabled &&
            q.marking !== "unscored" &&
            (q.input === "text"
              ? !v.eventAnswerKeys?.[q.id]?.trim()
              : !q.options.some((o) => o.id === v.eventAnswerKeys?.[q.id]))
          )
            ctx.addIssue({
              code: "custom",
              message: `Choose a correct answer for ${q.label}`,
            });
        }
        if (
          (q.input !== "text" && q.options.length < 2) ||
          new Set(q.options.map((o) => o.id)).size !== q.options.length
        )
          ctx.addIssue({
            code: "custom",
            message: `Choose at least two distinct options for ${q.label}`,
          });
        if (q.sampleIds?.some((id) => !v.samples.some((s) => s.id === id)))
          ctx.addIssue({ code: "custom", message: "Select available samples" });
        if (
          q.enabled &&
          q.scope !== "event" &&
          q.kind === "custom" &&
          v.samples.some(
            (s) =>
              (!q.sampleIds || q.sampleIds.includes(s.id)) &&
              !q.options.some(
                (o) =>
                  o.id ===
                  v.coffees.find((c) => c.id === s.coffeeId)?.answers?.[q.id],
              ),
          )
        )
          ctx.addIssue({
            code: "custom",
            message: `Choose a correct answer for ${q.label} on each applicable coffee`,
          });
      }
    }
    if (
      new Set(v.coffees.map((c) => c.id)).size !== v.coffees.length ||
      new Set(v.samples.map((s) => s.id)).size !== v.samples.length ||
      new Set(v.samples.map((s) => s.label.toUpperCase())).size !==
        v.samples.length ||
      v.samples.some(
        (s) =>
          !v.coffees.some((c) => c.id === s.coffeeId) ||
          v.coffees.some((c) => c.id === s.id),
      )
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Use unique sample labels and separate sample IDs, linked to available coffees",
      });
    if (
      !v.questions &&
      v.mode === "identify" &&
      !v.fields.process &&
      !v.fields.fermentation &&
      v.fields.origin === "none" &&
      !v.fields.altitude
    )
      ctx.addIssue({
        code: "custom",
        message: "Enable at least one identification question",
      });
  });
export type TastingConfig = z.infer<typeof tastingConfigSchema>;
export type Coffee = z.infer<typeof coffeeSchema>;
export type TastingSample = TastingConfig["samples"][number];
export type TastingAnswer = {
  sampleId: string;
  responses?: Record<string, string>;
  coffeeId?: string;
  process?: string;
  fermentation?: string;
  origin?: string;
  altitude?: string;
};
export type TastingStatus = "draft" | "open" | "closed" | "revealed";
export type TastingSummary = {
  id: string;
  title: string;
  code: string;
  mode: TastingConfig["mode"];
  status: TastingStatus;
  created_at: string;
};
export type TastingEvent = TastingSummary & {
  config: TastingConfig;
  revision: number;
};
export type TastingSetup = {
  id: string;
  title: string;
  mode?: TastingConfig["mode"];
  config: TastingConfig;
  revision: number;
  created_at: string;
  updated_at: string;
};
export type TastingSetupSummary = Omit<TastingSetup, "config"> & {
  mode: TastingConfig["mode"];
  preview?: {
    theme?: string;
    coffees: { name: string; color?: string }[];
    total: number;
  };
};
export type TastingStanding = Standing & {
  submittedAt: string;
  elapsedMs: number;
};
export type PublicTastingCoffee = Pick<
  Coffee,
  | "id"
  | "name"
  | "roaster"
  | "origin"
  | "process"
  | "processingDescription"
  | "fermentation"
  | "varietal"
  | "notes"
  | "color"
  | "originCode"
  | "matchPoints"
>;
export type PublicTastingConfig = Omit<
  TastingConfig,
  "coffees" | "samples" | "eventAnswerKeys"
> & {
  coffees: PublicTastingCoffee[];
  samples: { id: string; label: string; altitudeThreshold?: number }[];
};
export type TastingState = {
  eventAnswerKeys?: Record<string, string>;
  id: string;
  title: string;
  code: string;
  status: TastingStatus;
  mode: TastingConfig["mode"];
  revision: number;
  serverTime: string;
  deadline: string | null;
  openedAt: string | null;
  config: PublicTastingConfig;
  entryCount: number;
  submittedCount: number;
  standings: TastingStanding[];
  entry?: {
    id: string;
    name: string;
    email: string;
    submittedAt: string | null;
    answers: TastingAnswer[];
    score?: number;
  };
  reveal?: {
    sampleId: string;
    answers?: Record<string, string>;
    coffee: PublicTastingCoffee;
    country: string;
    continent: string;
    altitude: string;
  }[];
  hostConfig?: TastingConfig;
  hostEntries?: {
    id: string;
    name: string;
    email: string;
    submittedAt: string | null;
    score: number | null;
  }[];
  displayToken?: string;
  owner?: boolean;
  setupId?: string | null;
  ratedAt?: string | null;
  myRatings?: Record<string, number>;
  summary?: TastingResults;
  shareToken?: string;
  shareNames?: boolean;
  presentationSection?: string;
  presentationPage?: number;
  presentationStep?: number;
};
export type TastingResults = {
  display?: { favouriteLimit?: number; showDislikes?: boolean };
  ratings?: boolean;
  submitted: number;
  samples: {
    id: string;
    label: string;
    coffee: PublicTastingCoffee;
    correct: number;
    total: number;
    attributes: {
      label: string;
      correct: number;
      total: number;
      answer?: string;
    }[];
    positive: number;
    negative: number;
    net: number;
  }[];
};
export function coffeeLabel(index: number, style: "letters" | "numbers") {
  return style === "numbers"
    ? String(index + 1)
    : index < 26
      ? String.fromCharCode(65 + index)
      : `A${String.fromCharCode(65 + index - 26)}`;
}
export function newCoffee(index = 0): Coffee {
  return {
    id: crypto.randomUUID(),
    color: coffeeColors[index % coffeeColors.length],
    originCode: "",
    decaf: false,
    name: `Coffee ${index + 1}`,
    roaster: "",
    origin: "",
    country: "231",
    continent: "Africa",
    process: "washed",
    fermentation: "traditional",
    altitude: 1700,
    varietal: "",
    notes: "",
  };
}
export function newTastingConfig(
  mode: TastingConfig["mode"] = "identify",
): TastingConfig {
  const coffees = [newCoffee(0), newCoffee(1), newCoffee(2)];
  return {
    mode,
    durationMinutes: 30,
    labelStyle: "letters",
    instructions: "",
    fields: {
      process: true,
      fermentation: true,
      origin: "none",
      altitude: false,
      altitudeThreshold: 1700,
    },
    points: { process: 1, fermentation: 1, origin: 1, altitude: 1, match: 1 },
    coffees,
    samples: coffees.map((c, i) => ({
      id: crypto.randomUUID(),
      label: coffeeLabel(i, "letters"),
      coffeeId: c.id,
    })),
  };
}
export function publicTastingConfig(
  config: TastingConfig,
): PublicTastingConfig {
  const { eventAnswerKeys: privateKeys, ...publicFields } = config;
  void privateKeys;
  return {
    ...publicFields,
    samples: config.samples.map(({ id, label, coffeeId }) => ({
      id,
      label,
      altitudeThreshold:
        config.coffees.find((c) => c.id === coffeeId)?.altitudeThreshold ??
        config.fields.altitudeThreshold,
    })),
    coffees:
      config.mode === "match"
        ? [...config.coffees]
            .sort(
              (a, b) =>
                a.roaster.localeCompare(b.roaster) ||
                a.name.localeCompare(b.name) ||
                a.id.localeCompare(b.id),
            )
            .map(
              ({
                id,
                name,
                roaster,
                origin,
                process,
                processingDescription,
                fermentation,
                varietal,
                notes,
                color,
                originCode,
                matchPoints,
              }) => ({
                id,
                name,
                roaster,
                origin,
                process,
                processingDescription,
                fermentation,
                varietal,
                notes,
                color,
                originCode,
                ...(matchPoints === undefined ? {} : { matchPoints }),
              }),
            )
        : [],
  };
}
export const coffeeColors = [
  "#e5dbf5",
  "#d9ecdf",
  "#f7e1d3",
  "#dce9f7",
  "#f5e9c9",
  "#eed9e6",
  "#d9eeec",
  "#eadfd3",
  "#e4e9c9",
  "#f3dcdc",
];
export function coffeeColor(
  id: string,
  coffees: { id: string; color?: string }[],
) {
  const saved = coffees.find((c) => c.id === id)?.color;
  if (saved) return saved;
  const index = Math.max(
    0,
    coffees.findIndex((coffee) => coffee.id === id),
  );
  if (index < coffeeColors.length) return coffeeColors[index];
  return `hsl(${Math.round(index * 137.508) % 360} 55% ${87 + Math.floor(index / 10)}%)`;
}
export function tastingScore(
  config: TastingConfig,
  answers: TastingAnswer[],
): number {
  const eventAnswer = answers.find((a) => a.sampleId === eventResponseId);
  const bonus = eventQuestions(config).reduce(
    (n, q) =>
      n +
      (isCorrect(
        q,
        questionAnswer(q, eventAnswer),
        config.eventAnswerKeys?.[q.id],
      )
        ? questionPoints(q, questionAnswer(q, eventAnswer))
        : 0),
    0,
  );
  return config.samples.reduce((total, s) => {
    const c = config.coffees.find((c) => c.id === s.coffeeId)!;
    const a = answers.find((a) => a.sampleId === s.id);
    if (!a) return total;
    if (config.mode === "match")
      return (
        total +
        (a.coffeeId === c.id ? (c.matchPoints ?? config.points.match) : 0)
      );
    return (
      total +
      sampleQuestions(config, s.id).reduce(
        (n, q) =>
          n +
          (questionAnswer(q, a) ===
          correctAnswer(q, c, config.fields.altitudeThreshold)
            ? questionPoints(q, questionAnswer(q, a))
            : 0),
        0,
      )
    );
  }, bonus);
}
export function submissionWarnings(
  config: PublicTastingConfig,
  answers: TastingAnswer[],
) {
  let missing = eventQuestions(config).filter(
    (q) =>
      q.marking !== "unscored" &&
      !questionAnswer(
        q,
        answers.find((a) => a.sampleId === eventResponseId),
      ),
  ).length;
  for (const s of config.samples) {
    const a = answers.find((a) => a.sampleId === s.id);
    if (config.mode === "match") {
      if (!a?.coffeeId) missing++;
    } else {
      missing += sampleQuestions(config, s.id).filter(
        (q) => !questionAnswer(q, a),
      ).length;
    }
  }
  const counts = new Map<string, number>();
  if (config.mode === "match")
    for (const a of answers)
      if (a.coffeeId) counts.set(a.coffeeId, (counts.get(a.coffeeId) || 0) + 1);
  return {
    missing,
    duplicates: config.coffees
      .filter((c) => (counts.get(c.id) || 0) > 1)
      .map((c) => c.name),
  };
}
