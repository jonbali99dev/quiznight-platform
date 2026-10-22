import type { TastingState, TastingAnswer } from "./tasting";
import {
  eventResponseId,
  isCorrect,
  questionAnswer,
  sampleQuestions,
  type TastingQuestion,
} from "./tasting-questions";

export type AnswerOutcome = "correct" | "incorrect" | "unanswered";
export function publishedKey(
  state: TastingState,
  q: TastingQuestion,
  sampleId: string,
) {
  if (state.status !== "revealed" || q.marking === "unscored") return undefined;
  if (sampleId === eventResponseId) return state.eventAnswerKeys?.[q.id];
  const reveal = state.reveal?.find((s) => s.sampleId === sampleId);
  if (!reveal) return undefined;
  if (reveal.answers?.[q.id] !== undefined) return reveal.answers[q.id];
  // Existing events using the original built-in question fields remain reviewable.
  if (q.kind === "process" || q.kind === "fermentation")
    return reveal.coffee[q.kind];
  if (q.kind === "country" || q.kind === "continent" || q.kind === "altitude")
    return reveal[q.kind];
  return undefined;
}
export function questionOutcome(
  state: TastingState,
  q: TastingQuestion,
  sampleId: string,
  answer?: TastingAnswer,
): AnswerOutcome | undefined {
  const key = publishedKey(state, q, sampleId);
  if (key === undefined) return undefined;
  const value = state.entry?.submittedAt
    ? questionAnswer(q, answer)
    : undefined;
  if (!value?.trim()) return "unanswered";
  return isCorrect(q, value, key) ? "correct" : "incorrect";
}
export function sampleReview(
  state: TastingState,
  sampleId: string,
  answer?: TastingAnswer,
) {
  if (state.status !== "revealed") return undefined;
  if (state.config.mode === "match") {
    const coffee = state.reveal?.find((s) => s.sampleId === sampleId)?.coffee;
    if (!coffee) return undefined;
    const outcome: AnswerOutcome =
      !state.entry?.submittedAt || !answer?.coffeeId
        ? "unanswered"
        : answer.coffeeId === coffee.id
          ? "correct"
          : "incorrect";
    return { correct: outcome === "correct" ? 1 : 0, total: 1, outcome };
  }
  const outcomes = sampleQuestions(state.config, sampleId)
    .map((q) => questionOutcome(state, q, sampleId, answer))
    .filter((v) => v !== undefined);
  return {
    correct: outcomes.filter((v) => v === "correct").length,
    total: outcomes.length,
  };
}
