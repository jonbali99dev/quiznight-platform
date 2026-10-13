"use client";
import { Coffee, Trophy, Sparkles } from "lucide-react";
import type { PublicSlide, Standing } from "@/lib/model";
import { Media } from "./media";
export function SlideView({
  slide,
  standings = [],
  revealed = false,
  results = [],
  compact = false,
  role = "host",
}: {
  slide: PublicSlide;
  standings?: Standing[];
  revealed?: boolean;
  results?: { option: number; total: number }[];
  compact?: boolean;
  role?: "host" | "player" | "display";
}) {
  const max = Math.max(1, ...results.map((r) => r.total));
  return (
    <article
      className={`slide theme-${slide.theme} slide-${slide.kind} ${compact ? "compact" : ""}`}
    >
      <div className="slide-top">
        <span>
          SLURPSUP<span className="dot">●</span>
        </span>
        <span>
          {slide.kind === "question"
            ? "BACK YOURSELF"
            : slide.segment || "COFFEE & COMMUNITY"}
        </span>
      </div>
      <div className="slide-content">
        <span className="eyebrow">
          {slide.kind === "round"
            ? "A NEW ROUND"
            : slide.kind === "preference"
              ? "THE PEOPLE’S CHOICE"
              : slide.kind === "leaderboard"
                ? "A LITTLE FRIENDLY COMPETITION"
                : slide.kind === "question"
                  ? slide.segment
                  : ""}
        </span>
        <h1>{slide.title}</h1>
        {slide.body && <p className="slide-body">{slide.body}</p>}
        {slide.image && (
          <Media image={slide.image} alt={slide.title} role={role} />
        )}
        {slide.kind === "title" && !slide.image && (
          <div className="coffee-illustration" aria-hidden="true">
            <div className="orbit" />
            <div className="coffee-cup">
              <Coffee size={104} strokeWidth={1.2} />
            </div>
            <span className="floating-label">
              GOOD PEOPLE.
              <br />
              GREAT QUESTIONS.
            </span>
            <Sparkles className="sparkle" size={40} />
          </div>
        )}
        {slide.kind === "round" && (
          <div className="round-art" aria-hidden="true">
            <span>
              {slide.segment.match(/\d+/)?.[0]?.padStart(2, "0") ?? "✳"}
            </span>
            <Coffee size={88} strokeWidth={1} />
          </div>
        )}
        {slide.kind === "question" && (
          <div className="slide-options">
            {slide.options.map((o, i) => (
              <div
                key={i}
                className={`slide-option ${revealed && slide.correct?.includes(i) ? "correct" : ""}`}
              >
                <b>{String.fromCharCode(65 + i)}</b>
                <span>{o}</span>
                {revealed && results.length > 0 && (
                  <small>
                    {results.find((r) => r.option === i)?.total ?? 0}
                  </small>
                )}
              </div>
            ))}
          </div>
        )}
        {slide.kind === "preference" && (
          <div className="preference-results">
            {slide.options.map((o, i) => {
              const total = results.find((r) => r.option === i)?.total ?? 0;
              return (
                <div key={i}>
                  <span>{o}</span>
                  {revealed && (
                    <>
                      <b>{total}</b>
                      <div
                        className="bar"
                        style={{
                          width: `${Math.max(2, (total / max) * 100)}%`,
                        }}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {slide.kind === "leaderboard" && (
          <div className="standings">
            {standings.length ? (
              standings.slice(0, 10).map((s) => (
                <div key={s.id} className={s.rank === 1 ? "winner" : ""}>
                  <span className="rank">
                    {s.rank === 1 ? (
                      <Trophy size={20} />
                    ) : (
                      String(s.rank).padStart(2, "0")
                    )}
                  </span>
                  <strong>{s.name}</strong>
                  <b>
                    {s.score.toLocaleString()}
                    <small> pts</small>
                  </b>
                </div>
              ))
            ) : (
              <p className="muted">The host will reveal the standings here.</p>
            )}
          </div>
        )}
      </div>
      <div className="slide-bottom">
        <span>COME FOR THE COFFEE. STAY FOR THE COMPANY.</span>
        <span>
          {slide.kind === "question"
            ? `${slide.duration}s · ${slide.scoring === "speed" ? "1,000 → 500" : "1,000"} points`
            : "MADE FOR SHARING"}
        </span>
      </div>
    </article>
  );
}
