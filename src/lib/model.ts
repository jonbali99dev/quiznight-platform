import { z } from "zod";

export const kinds = [
  "title",
  "content",
  "round",
  "question",
  "preference",
  "leaderboard",
  "join",
  "map",
] as const;
export type SlideKind = (typeof kinds)[number];
export const slideSchema = z
  .object({
    id: z.string().uuid(),
    kind: z.enum(kinds),
    title: z.string().trim().min(1).max(300),
    body: z.string().max(6000),
    notes: z.string().max(6000),
    image: z.string().max(2000),
    segment: z.string().max(120),
    options: z.array(z.string().trim().min(1).max(300)).max(12),
    correct: z.array(z.number().int().min(0).max(11)),
    duration: z.number().int().min(5).max(300),
    scoring: z.enum(["speed", "fixed"]),
    preferenceMode: z.enum(["single", "allocation"]),
    delivery: z.enum(["single", "round"]),
    theme: z.enum(["cream", "violet", "dark"]),
    inheritBackground: z.boolean().optional(),
    background: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    backgroundImage: z.string().max(2000).optional(),
    textColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    accentColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    font: z.enum(["sans", "serif"]).optional(),
    titleSize: z.number().min(20).max(90).optional(),
    bodySize: z.number().min(12).max(36).optional(),
    padding: z.number().min(16).max(80).optional(),
    align: z.enum(["left", "center"]).optional(),
    imageLayout: z
      .enum(["left", "right", "large", "fullscreen", "background"])
      .optional(),
    imageFit: z.enum(["contain", "cover"]).optional(),
    brand: z.string().max(120).optional(),
    footer: z.string().max(300).optional(),
    showTimer: z.boolean().optional(),
    showTitle: z.boolean().optional(),
    showBody: z.boolean().optional(),
    showLabels: z.boolean().optional(),
    mapCountries: z
      .array(z.string().regex(/^\d{3}$/))
      .max(12)
      .optional(),
  })
  .superRefine((s, ctx) => {
    if (
      ["question", "map", "preference"].includes(s.kind) &&
      s.options.length < 2
    )
      ctx.addIssue({
        code: "custom",
        message: "Add at least two answer options",
        path: ["options"],
      });
    if (
      ["question", "map"].includes(s.kind) &&
      (s.correct.length < 1 ||
        new Set(s.correct).size !== s.correct.length ||
        s.correct.some((i) => i >= s.options.length))
    )
      ctx.addIssue({
        code: "custom",
        message: "Select at least one correct answer",
        path: ["correct"],
      });
    if (
      s.kind === "map" &&
      (!s.mapCountries ||
        s.mapCountries.length !== s.options.length ||
        new Set(s.mapCountries).size !== s.mapCountries.length)
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a different country for each option",
        path: ["mapCountries"],
      });
  });
export type Slide = z.infer<typeof slideSchema>;
export type PublicSlide = Omit<Slide, "correct" | "notes"> & {
  correct?: number[];
};
export type PresentationSettings = {
  background?: string;
  backgroundImage?: string;
  textColor?: string;
  accentColor?: string;
  chartColors?: string[];
  motion?: "system" | "animated" | "reduced";
  font?: "sans" | "serif";
  brand?: string;
};
export type Deck = {
  settings?: PresentationSettings;
  id: string;
  title: string;
  slides: Slide[];
  updated_at: string;
  revision: number;
};
export type SessionSummary = {
  id: string;
  title: string;
  code: string;
  mode: "team" | "solo";
  status: string;
  created_at: string;
};
export type Standing = {
  id: string;
  name: string;
  score: number;
  rank: number;
  previousScore?: number;
  previousRank?: number;
  colorIndex?: number;
  avatar?: string;
};
export type ResponseRecord = {
  id: string;
  entry_id: string;
  slide_id: string;
  answer: number | number[];
  points: number;
  elapsed_ms: number;
  name: string;
};
export type SessionState = {
  id: string;
  title: string;
  code: string;
  mode: "team" | "solo";
  status: "lobby" | "live" | "finished";
  phase:
    | "ready"
    | "countdown"
    | "answering"
    | "celebrating"
    | "closed"
    | "revealing"
    | "revealed";
  index: number;
  slide: PublicSlide;
  settings?: PresentationSettings;
  slides?: Slide[];
  roundSlides: PublicSlide[];
  slideCount: number;
  serverTime: string;
  openedAt: string | null;
  deadline: string | null;
  revealAt?: string | null;
  attempt: string | null;
  registrationOpen: boolean;
  standings: Standing[];
  publishedStandings?: Standing[];
  entries?: {
    id: string;
    name: string;
    players: string[];
    avatar?: string;
    active?: boolean;
  }[];
  expectedCount?: number;
  closeReason?: "all" | "time" | "host";
  transitionAt?: string | null;
  autoFlow?: boolean;
  responses?: ResponseRecord[];
  answeredCount: number;
  entryCount: number;
  entry?: { id: string; name: string; avatar?: string; eligible?: boolean };
  myAnswers: ResponseRecord[];
  results?: { option: number; total: number }[];
  displayToken?: string;
  scoringNote?: string;
};
export function newSlide(kind: SlideKind = "question"): Slide {
  return {
    id: crypto.randomUUID(),
    kind,
    title:
      kind === "join"
        ? "Join the game"
        : kind === "map"
          ? "Find Honduras"
          : kind === "question"
            ? "Your next question"
            : kind === "leaderboard"
              ? "The standings"
              : kind === "round"
                ? "A new round"
                : kind === "preference"
                  ? "Which was your favourite coffee?"
                  : "Something worth sharing",
    body: "",
    notes: "",
    image: "",
    segment: "Round 1",
    options:
      kind === "map"
        ? ["A", "B", "C", "D"]
        : ["Option A", "Option B", "Option C", "Option D"],
    ...(kind === "map" ? { mapCountries: ["340", "320", "222", "484"] } : {}),
    correct: [0],
    duration: 30,
    scoring: "speed",
    preferenceMode: "single",
    delivery: "single",
    theme: kind === "round" ? "violet" : "cream",
  };
}
export function scoreAnswer(
  elapsedMs: number,
  durationSeconds: number,
  correct: boolean,
  mode: "speed" | "fixed" = "speed",
): number {
  if (!correct || elapsedMs < 0 || elapsedMs >= durationSeconds * 1000)
    return 0;
  return mode === "fixed"
    ? 1000
    : Math.round(1000 - (500 * elapsedMs) / (durationSeconds * 1000));
}
export function safeImage(url: string): boolean {
  return url === "" || /^https:\/\//i.test(url) || /^\/[^/]/.test(url);
}
export function sampleDeck(): Slide[] {
  const title = {
    ...newSlide("title"),
    title: "A good night.\nA great coffee.",
    body: "SLURPSUP · COFFEE, COMMUNITY & A LITTLE COMPETITION",
    theme: "violet" as const,
  };
  const round = {
    ...newSlide("round"),
    title: "Trust your taste.",
    body: "Round 1 · Blind coffee\nTake a sip. Compare notes. Then back yourself.",
  };
  const q1 = {
    ...newSlide(),
    title: "Which tasting notes best describe this coffee?",
    options: [
      "Blueberries, strawberries, orange cake",
      "Pineapple, cranberry, hibiscus",
      "Lemongrass, watermelon, caramel",
    ],
    correct: [0],
  };
  const q2 = {
    ...newSlide(),
    title: "How was this coffee processed?",
    options: ["Washed", "Honey", "Natural"],
    correct: [2],
  };
  const reveal = {
    ...newSlide("content"),
    title: "Meet the coffee.",
    body: "Ethiopia · Guji\nNatural process · Landrace varietal\nRoasted by Dak\n\nBlueberries, strawberries, orange cake.",
  };
  const board = { ...newSlide("leaderboard"), title: "How are we looking?" };
  const favourite = {
    ...newSlide("preference"),
    title: "Which coffee gets your vote?",
    options: [
      "Ethiopia · Dak",
      "Yunnan · Offshoot",
      "Rwanda · Path",
      "Honduras · ONA",
      "Colombia · Caffeine Control",
    ],
    body: "Choose your favourite. This vote is separate from the competition.",
  };
  return [title, round, q1, q2, reveal, board, favourite];
}
