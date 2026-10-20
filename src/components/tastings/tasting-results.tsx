import type { TastingResults, TastingStanding } from "@/lib/tasting";
import type { CSSProperties } from "react";
import { Medal } from "lucide-react";
import {
  accuracyScale,
  orderedSamples,
  rankedCoffees,
} from "@/lib/tasting-results";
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
function CoffeeCard({
  sample,
  children,
  className = "",
  style,
}: {
  sample: TastingResults["samples"][number];
  children?: React.ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <article
      className={`tasting-panel coffee-result-card ${className}`}
      style={{
        borderTop: `6px solid ${sample.coffee.color || "#8171ae"}`,
        ...style,
      }}
    >
      <header>
        <span className="badge">Sample {sample.label}</span>
        <h3>
          {sample.coffee.roaster ? `${sample.coffee.roaster} · ` : ""}
          {sample.coffee.name}
        </h3>
      </header>
      {sample.coffee.origin && (
        <p className="small muted">{sample.coffee.origin}</p>
      )}
      <p className="small">
        {sample.coffee.processingDescription || sample.coffee.process}
      </p>
      {children}
    </article>
  );
}
export function TastingResultsView({
  summary,
  section = "all",
}: {
  summary: TastingResults;
  section?: "all" | "coffees" | "favourites";
}) {
  const scale = accuracyScale(summary.samples),
    samples = orderedSamples(summary.samples);
  const worst = Math.max(1, ...samples.map((s) => -s.net));
  return (
    <div className="coffee-results">
      {section !== "favourites" && (
        <section aria-label="Coffee accuracy">
          <h2>Coffee accuracy</h2>
          <p className="result-legend">
            <span>
              <i className="correct-key" />
              Correct
            </span>
            <span>
              <i className="incorrect-key" />
              Incorrect
            </span>
          </p>
          <div
            className="accuracy-scroll"
            role="region"
            aria-label="Accuracy by sample; scroll for more coffees"
            tabIndex={0}
          >
            <div
              className="accuracy-grid"
              style={
                {
                  "--coffee-count": Math.max(1, samples.length),
                } as CSSProperties
              }
            >
              <div
                className="accuracy-axis"
                aria-label="Number of participants"
              >
                {scale.ticks.map((t) => (
                  <span key={t} style={{ bottom: `${(100 * t) / scale.max}%` }}>
                    {t}
                  </span>
                ))}
              </div>
              {samples.map((sample) => (
                <div
                  className="accuracy-column"
                  key={sample.id || sample.label}
                >
                  <div
                    className="accuracy-plot"
                    role="img"
                    aria-label={`Sample ${sample.label}: ${sample.correct} correct, ${sample.total - sample.correct} incorrect, ${sample.total} submissions`}
                    style={{
                      backgroundSize: `100% ${100 / (scale.ticks.length - 1)}%`,
                    }}
                  >
                    <div
                      className="accuracy-stack"
                      style={{ height: `${(100 * sample.total) / scale.max}%` }}
                    >
                      <div
                        className="accuracy-wrong"
                        style={{
                          height: `${sample.total ? (100 * (sample.total - sample.correct)) / sample.total : 0}%`,
                        }}
                      >
                        {sample.total - sample.correct >= scale.max / 10
                          ? sample.total - sample.correct
                          : null}
                      </div>
                      <div
                        className="accuracy-correct"
                        style={{
                          height: `${sample.total ? (100 * sample.correct) / sample.total : 0}%`,
                        }}
                      >
                        {sample.correct >= scale.max / 10
                          ? sample.correct
                          : null}
                      </div>
                    </div>
                  </div>
                  <CoffeeCard sample={sample}>
                    <p>
                      <b>
                        {sample.correct}/{sample.total}
                      </b>{" "}
                      correct · {sample.total - sample.correct} incorrect
                    </p>
                    {sample.attributes.map((a) => (
                      <p className="small" key={a.label}>
                        {a.label}
                        {a.answer ? ` · ${a.answer}` : ""}: {a.correct}/
                        {a.total} correct
                      </p>
                    ))}
                  </CoffeeCard>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
      {section !== "coffees" && summary.ratings && (
        <section aria-label="Coffee favourites">
          <h2>Coffee favourites</h2>
          <div className="favourite-grid">
            {rankedCoffees(summary.samples).map(({ sample, rank }) => {
              const podium = rank <= 3 && sample.net > 0,
                negative = sample.net < 0;
              return (
                <CoffeeCard
                  key={sample.id || sample.label}
                  sample={sample}
                  className={`${podium ? "podium" : ""} ${negative ? "negative" : ""}`}
                  style={
                    negative
                      ? ({
                          "--dislike-strength": Math.min(
                            1,
                            -sample.net / worst,
                          ),
                        } as CSSProperties)
                      : undefined
                  }
                >
                  {podium && (
                    <span
                      className="coffee-medal"
                      data-rank={rank}
                      role="img"
                      aria-label={`Place ${rank}`}
                    >
                      <Medal size={28} />
                      <b>{rank}</b>
                    </span>
                  )}
                  <div className="coffee-vote-totals">
                    <span>+{sample.positive} liked</span>
                    <span>−{sample.negative} disliked</span>
                    <strong>
                      {sample.net > 0 ? "+" : ""}
                      {sample.net} net
                    </strong>
                  </div>
                </CoffeeCard>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
