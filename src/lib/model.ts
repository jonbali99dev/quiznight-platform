import { z } from "zod";

export const kinds = [
  "title",
  "content",
  "round",
  "question",
  "preference",
  "leaderboard",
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
  })
  .superRefine((s, ctx) => {
    if (["question", "preference"].includes(s.kind) && s.options.length < 2)
      ctx.addIssue({
        code: "custom",
        message: "Add at least two answer options",
        path: ["options"],
      });
    if (
      s.kind === "question" &&
      (s.correct.length < 1 ||
        new Set(s.correct).size !== s.correct.length ||
        s.correct.some((i) => i >= s.options.length))
    )
      ctx.addIssue({
        code: "custom",
        message: "Select at least one correct answer",
        path: ["correct"],
      });
  });
export type Slide = z.infer<typeof slideSchema>;
export type PublicSlide = Omit<Slide, "correct" | "notes"> & {
  correct?: number[];
};
export type Deck = {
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
  phase: "ready" | "answering" | "closed" | "revealed";
  index: number;
  slide: PublicSlide;
  slides?: Slide[];
  roundSlides: PublicSlide[];
  slideCount: number;
  serverTime: string;
  openedAt: string | null;
  deadline: string | null;
  attempt: string | null;
  registrationOpen: boolean;
  standings: Standing[];
  entries?: { id: string; name: string; players: string[] }[];
  responses?: ResponseRecord[];
  answeredCount: number;
  entryCount: number;
  entry?: { id: string; name: string };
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
      kind === "question"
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
    options: ["Option A", "Option B", "Option C", "Option D"],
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
