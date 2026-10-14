import type { SessionState } from "@/lib/model";

export function ResponseCounter({
  state,
}: {
  state: Pick<
    SessionState,
    "expectedCount" | "entryCount" | "answeredCount" | "mode" | "settings"
  >;
}) {
  const total = state.expectedCount ?? state.entryCount;
  return (
    <span
      className="response-counter"
      aria-live="polite"
      data-motion={state.settings?.motion}
    >
      <strong key={state.answeredCount}>{state.answeredCount}</strong> / {total}{" "}
      {state.mode === "team" ? "teams" : "players"} answered
    </span>
  );
}

export function ResultsMarker({
  state,
}: {
  state: Pick<SessionState, "phase" | "closeReason" | "slide" | "settings">;
}) {
  if (state.phase !== "celebrating") return null;
  return (
    <div
      className="results-marker"
      role="status"
      data-motion={state.settings?.motion || "system"}
    >
      <strong>
        {state.closeReason === "all"
          ? "Everyone’s voted!"
          : state.closeReason === "host"
            ? "Answers locked"
            : "Time’s up!"}
      </strong>
      <span>
        {state.slide.kind === "preference"
          ? "Votes are in"
          : "Let’s see the results"}
      </span>
    </div>
  );
}
