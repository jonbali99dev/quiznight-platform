import { z } from "zod";
import type { Standing } from "./model";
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
  name: z.string().trim().min(1).max(160),
  roaster: z.string().max(120),
  origin: z.string().max(240),
  country: z.string().regex(/^\d{3}$/),
  continent: z.enum(continents),
  process: z.enum(processes),
  fermentation: z.enum(fermentations),
  altitude: z.number().int().min(0).max(6000),
  varietal: z.string().max(240),
  notes: z.string().max(1000),
});
export const tastingConfigSchema = z
  .object({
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
  | "fermentation"
  | "varietal"
  | "notes"
>;
export type PublicTastingConfig = Omit<TastingConfig, "coffees" | "samples"> & {
  coffees: PublicTastingCoffee[];
  samples: { id: string; label: string }[];
};
export type TastingState = {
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
  return {
    ...config,
    samples: config.samples.map(({ id, label }) => ({ id, label })),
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
                fermentation,
                varietal,
                notes,
              }) => ({
                id,
                name,
                roaster,
                origin,
                process,
                fermentation,
                varietal,
                notes,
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
export function coffeeColor(id: string, coffees: { id: string }[]) {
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
  return config.samples.reduce((total, s) => {
    const c = config.coffees.find((c) => c.id === s.coffeeId)!;
    const a = answers.find((a) => a.sampleId === s.id);
    if (!a) return total;
    if (config.mode === "match")
      return total + (a.coffeeId === c.id ? config.points.match : 0);
    const f = config.fields,
      p = config.points;
    return (
      total +
      (f.process && a.process === c.process ? p.process : 0) +
      (f.fermentation && a.fermentation === c.fermentation
        ? p.fermentation
        : 0) +
      (f.origin !== "none" &&
      a.origin === (f.origin === "country" ? c.country : c.continent)
        ? p.origin
        : 0) +
      (f.altitude &&
      a.altitude === (c.altitude >= f.altitudeThreshold ? "higher" : "lower")
        ? p.altitude
        : 0)
    );
  }, 0);
}
export function submissionWarnings(
  config: PublicTastingConfig,
  answers: TastingAnswer[],
) {
  let missing = 0;
  for (const s of config.samples) {
    const a = answers.find((a) => a.sampleId === s.id);
    if (config.mode === "match") {
      if (!a?.coffeeId) missing++;
    } else {
      if (config.fields.process && !a?.process) missing++;
      if (config.fields.fermentation && !a?.fermentation) missing++;
      if (config.fields.origin !== "none" && !a?.origin) missing++;
      if (config.fields.altitude && !a?.altitude) missing++;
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
