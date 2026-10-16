import type { TastingResults, TastingStanding } from "@/lib/tasting";
import { coffeeColor } from "@/lib/tasting";
export function submissionDuration(ms?: number | null) {
  if (ms == null) return "—";
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
export function TastingStandings({
  standings,
}: {
  standings: TastingStanding[];
}) {
  return standings.length ? (
    <ol className="tasting-rankings">
      {standings.map((person) => (
        <li key={person.id} value={person.rank}>
          <strong>{person.name}</strong>
          <span>{person.score.toLocaleString()} pts</span>
          <time
            aria-label="Submission duration"
            dateTime={person.submittedAt}
            title={
              person.submittedAt
                ? new Date(person.submittedAt).toLocaleString()
                : undefined
            }
          >
            {submissionDuration(person.elapsedMs)}
          </time>
        </li>
      ))}
    </ol>
  ) : (
    <p>No submissions yet.</p>
  );
}
export function TastingResultsView({
  summary,
  section = "all",
}: {
  summary: TastingResults;
  section?: "all" | "coffees" | "favourites";
}) {
  return (
    <div className="tasting-result-cards">
      {summary.samples.map((sample, i) => (
        <article
          className="tasting-panel"
          key={sample.id || sample.label}
          style={{
            borderTop: `6px solid ${coffeeColor(
              sample.coffee.id || String(i),
              summary.samples.map((s, n) => ({
                ...s.coffee,
                id: s.coffee.id || String(n),
              })),
            )}`,
          }}
        >
          <header>
            <span className="badge">Sample {sample.label}</span>
            <h3>
              {sample.coffee.roaster ? `${sample.coffee.roaster} · ` : ""}
              {sample.coffee.name}
            </h3>
          </header>
          {section !== "favourites" && (
            <>
              <p>
                <b>
                  {sample.correct}/{sample.total}
                </b>{" "}
                correct · {sample.total - sample.correct} incorrect
              </p>
              <div className="accuracy-track">
                <div
                  style={{
                    width: `${sample.total ? (100 * sample.correct) / sample.total : 0}%`,
                    background: sample.coffee.color || "#8171ae",
                  }}
                />
              </div>
              {sample.attributes.map((a) => (
                <p className="small" key={a.label}>
                  {a.label}
                  {a.answer ? ` · ${a.answer}` : ""}: {a.correct}/{a.total}{" "}
                  correct
                </p>
              ))}
            </>
          )}
          {section !== "coffees" && summary.ratings && (
            <div className="coffee-vote-totals">
              <span>+{sample.positive} liked</span>
              <span>−{sample.negative} disliked</span>
              <strong>
                {sample.net > 0 ? "+" : ""}
                {sample.net} net
              </strong>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
