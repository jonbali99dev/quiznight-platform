import type {
  PublicTastingConfig,
  TastingResults,
  TastingStanding,
} from "@/lib/tasting";
import type { CSSProperties } from "react";
import { eventTheme } from "@/lib/event-themes";
import { Heart, HeartCrack } from "lucide-react";
import { orderedSamples, rankedCoffees } from "@/lib/tasting-results";
import { tastingPresentation } from "@/lib/tasting-presentation";
import { SampleIdentity } from "./sample-identity";
import { TeamAvatar } from "../team-avatar";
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
          <strong>
            {person.avatar && <TeamAvatar avatar={person.avatar} />}
            {person.name}
          </strong>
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
  rank,
  config,
}: {
  sample: TastingResults["samples"][number];
  children?: React.ReactNode;
  className?: string;
  style?: CSSProperties;
  rank?: number;
  config?: PublicTastingConfig;
}) {
  return (
    <article
      className={`tasting-panel coffee-result-card ${className}`}
      data-rank={rank}
      style={{
        ...style,
      }}
    >
      <header>
        <span
          className="coffee-letter-tile"
          style={{
            background: eventTheme(config?.eventTheme).dark
              ? "var(--sample-tile)"
              : sample.coffee.color || "#cdc5e4",
            color: "var(--sample-ink, #17131e)",
          }}
          aria-label={`Sample ${sample.label}`}
        >
          <SampleIdentity label={sample.label} config={config} tileOnly />
        </span>
        <h3
          title={[sample.coffee.roaster, sample.coffee.name]
            .filter(Boolean)
            .join(" · ")}
        >
          {sample.coffee.roaster ? `${sample.coffee.roaster} · ` : ""}
          {sample.coffee.name}
        </h3>
        {rank && (
          <span
            className="coffee-medal"
            data-rank={rank}
            role="img"
            aria-label={`Place ${rank}`}
          >
            <b>{rank}</b>
          </span>
        )}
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
  page,
  pageSize,
  compact = false,
  config,
  visibleIds,
}: {
  summary: TastingResults;
  section?: "all" | "coffees" | "favourites";
  page?: number;
  pageSize?: number;
  compact?: boolean;
  config?: PublicTastingConfig;
  visibleIds?: Set<string>;
}) {
  const ordered = orderedSamples(summary.samples);
  const paged = <T,>(items: T[]) =>
    pageSize
      ? items.slice((page || 0) * pageSize, ((page || 0) + 1) * pageSize)
      : items;
  const samples = paged(ordered);
  const settings = config
    ? tastingPresentation(config)
    : {
        favouriteLimit: summary.display?.favouriteLimit ?? 3,
        showDislikes: summary.display?.showDislikes ?? true,
      };
  const favourites = rankedCoffees(summary.samples).slice(
    0,
    settings.favouriteLimit,
  );
  const count =
    section === "favourites" ? favourites.length : summary.samples.length;
  const visibleCount = pageSize ? Math.min(pageSize, count) : count;
  const columns =
    section === "favourites" && visibleCount <= 3
      ? Math.max(1, visibleCount)
      : Math.max(1, Math.ceil(Math.sqrt(visibleCount)));
  const gridStyle = compact
    ? ({
        "--reveal-columns": columns,
        "--reveal-rows": Math.max(1, Math.ceil(visibleCount / columns)),
        "--card-padding":
          visibleCount > 20 ? ".3cqw" : visibleCount > 12 ? ".4cqw" : ".6cqw",
        "--card-gap":
          visibleCount > 20 ? ".1cqw" : visibleCount > 12 ? ".15cqw" : ".2cqw",
        "--card-font": `${visibleCount > 20 ? 0.72 : visibleCount > 12 ? 0.9 : visibleCount > 9 ? 1.15 : 1.35}cqw`,
      } as CSSProperties)
    : undefined;
  const worst = Math.max(1, ...samples.map((s) => -s.net));
  return (
    <div
      className={`coffee-results ${compact ? "projector-results" : ""} ${section === "favourites" && visibleCount <= 3 ? "favourite-podium" : ""}`}
      style={gridStyle}
    >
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
          <div className="coffee-reveal-grid">
            {samples.map((sample) => {
              const shownDetails = [
                sample.coffee.origin,
                sample.coffee.processingDescription || sample.coffee.process,
              ].map((value) => value?.trim().toLowerCase());
              const answers = [
                ...new Set(
                  sample.attributes
                    .map((a) => a.answer?.trim() || "")
                    .filter(
                      (answer) =>
                        answer.length > 0 &&
                        !shownDetails.includes(answer.toLowerCase()),
                    ),
                ),
              ].join(" · ");
              return visibleIds && !visibleIds.has(sample.id) ? (
                <article
                  className="coffee-result-placeholder"
                  key={sample.id}
                  aria-label={`Sample ${sample.label} awaiting reveal`}
                >
                  <SampleIdentity label={sample.label} config={config} />
                  <span>Awaiting reveal</span>
                </article>
              ) : (
                <CoffeeCard
                  sample={sample}
                  config={config}
                  key={sample.id || sample.label}
                >
                  {compact && answers && (
                    <p
                      className="small coffee-attribute-answers"
                      title={answers}
                    >
                      {answers}
                    </p>
                  )}
                  {!compact &&
                    sample.attributes.map((a) => (
                      <p className="small" key={a.label}>
                        {a.label}
                        {a.answer ? ` · ${a.answer}` : ""}: {a.correct}/
                        {a.total} correct
                      </p>
                    ))}
                  <div
                    className="coffee-accuracy"
                    role="img"
                    aria-label={`Sample ${sample.label}: ${sample.correct} correct, ${sample.total - sample.correct} incorrect, ${sample.total} submissions`}
                  >
                    <b>
                      {sample.correct}/{sample.total} correct
                    </b>
                    <div className="coffee-proportion-bar">
                      <span
                        className="accuracy-correct"
                        style={{
                          width: `${sample.total ? (100 * sample.correct) / sample.total : 0}%`,
                        }}
                      />
                      <span
                        className="accuracy-wrong"
                        style={{
                          width: `${sample.total ? (100 * (sample.total - sample.correct)) / sample.total : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </CoffeeCard>
              );
            })}
          </div>
        </section>
      )}
      {section !== "coffees" && summary.ratings && (
        <section aria-label="Coffee favourites">
          <h2>Coffee favourites</h2>
          <div className="favourite-grid">
            {paged(favourites).map(({ sample, rank }) => {
              if (visibleIds && !visibleIds.has(sample.id))
                return (
                  <article
                    className="coffee-result-placeholder"
                    key={sample.id}
                    data-rank={rank}
                    aria-label={`Place ${rank} awaiting reveal`}
                  >
                    <b>{rank}</b>
                    <span>Awaiting reveal</span>
                  </article>
                );
              const podium = rank <= 3 && sample.net > 0,
                negative = sample.net < 0;
              return (
                <CoffeeCard
                  key={sample.id || sample.label}
                  sample={sample}
                  config={config}
                  className={`${podium ? "podium" : ""} ${negative ? "negative" : ""}`}
                  rank={podium ? rank : undefined}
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
                  <div className="coffee-vote-totals">
                    <span>+{sample.positive} liked</span>
                    {settings?.showDislikes !== false && (
                      <span>−{sample.negative} disliked</span>
                    )}
                  </div>
                  <strong
                    className="coffee-heart-score"
                    aria-label={`${sample.net > 0 ? "Plus" : sample.net < 0 ? "Minus" : "Zero"} ${Math.abs(sample.net)} net favourite points`}
                  >
                    {negative ? (
                      <HeartCrack aria-hidden="true" />
                    ) : (
                      <Heart aria-hidden="true" />
                    )}
                    {sample.net > 0 ? "+" : ""}
                    {sample.net}
                  </strong>
                </CoffeeCard>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
