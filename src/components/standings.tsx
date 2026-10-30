"use client";
import { useEffect, useRef, type CSSProperties } from "react";
import type { PresentationSettings, Standing } from "@/lib/model";
import { TeamAvatar } from "./team-avatar";

export function Standings({
  standings,
  revealed,
  palette,
  motion,
  animate = revealed,
  role = "host",
  times,
  limit = 10,
  visibleIds,
}: {
  standings: Standing[];
  times?: Record<string, string>;
  limit?: number;
  visibleIds?: Set<string>;
  revealed: boolean;
  palette: string[];
  motion?: PresentationSettings["motion"];
  animate?: boolean;
  role?: "host" | "player" | "display";
}) {
  const root = useRef<HTMLDivElement>(null);
  const animatedValues = useRef(new Map<string, string>());
  const visible = standings.slice(0, limit);
  const max = Math.max(
    1,
    ...visible.flatMap((team) => [team.score, team.previousScore || 0]),
  );
  const signature = JSON.stringify(
    visible
      .filter((team) => !visibleIds || visibleIds.has(team.id))
      .map((team, i) => ({
        id: team.id,
        score: team.score,
        previous: team.previousScore || 0,
        delay: Math.min(i, 5) * 120 + 300,
      })),
  );
  useEffect(() => {
    if (
      !animate ||
      motion === "reduced" ||
      (motion !== "animated" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    )
      return;
    const candidates = JSON.parse(signature) as {
      id: string;
      score: number;
      previous: number;
      delay: number;
    }[];
    const values = candidates.filter((value) => {
      const fingerprint = `${value.previous}:${value.score}`;
      if (animatedValues.current.get(value.id) === fingerprint) return false;
      animatedValues.current.set(value.id, fingerprint);
      return true;
    });
    const nodes = new Map(
      Array.from(
        root.current?.querySelectorAll<HTMLElement>(".score-value") || [],
      ).map((node) => [node.dataset.scoreId!, node]),
    );
    const started = performance.now();
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      values.forEach((value) => {
        const node = nodes.get(value.id);
        if (node) node.textContent = value.score.toLocaleString();
      });
    };
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => {
      if (preference.matches && motion !== "animated") finish();
    };
    preference.addEventListener("change", changed);
    const tick = (now: number) => {
      let complete = true;
      for (const value of values) {
        const progress = Math.min(
          1,
          Math.max(0, (now - started - value.delay) / 2200),
        );
        const eased = progress * progress * (3 - 2 * progress);
        const node = nodes.get(value.id);
        if (node)
          node.textContent = Math.round(
            value.previous + (value.score - value.previous) * eased,
          ).toLocaleString();
        if (progress < 1) complete = false;
      }
      if (!complete) frame = requestAnimationFrame(tick);
    };
    tick(started);
    return () => {
      preference.removeEventListener("change", changed);
      finish();
    };
  }, [signature, animate, motion]);
  return (
    <div
      ref={root}
      className={`standings ${animate ? "ranking-reveal" : ""}`}
      role="list"
      aria-label="Standings"
    >
      {visible.map((team, i) =>
        visibleIds && !visibleIds.has(team.id) ? (
          <div
            key={team.id}
            className="ranking-concealed"
            role="listitem"
            aria-label={`Place ${team.rank} awaiting reveal`}
          >
            <b>{team.rank}</b>
            <span>Awaiting reveal</span>
          </div>
        ) : (
          <div
            key={team.id}
            role="listitem"
            aria-label={`${team.rank}. ${team.name}, ${team.score.toLocaleString()} points${times?.[team.id] ? `, submitted in ${times[team.id]}` : ""}`}
            className={team.rank === 1 ? "winner" : ""}
            style={
              {
                "--rank-delay": `${Math.min(i, 5) * 120}ms`,
                "--chart-color":
                  palette[(team.colorIndex ?? i) % palette.length],
                "--score-from": Math.max(0, team.previousScore || 0) / max,
                "--score-to": Math.max(0, team.score) / max,
                ...(team.previousRank
                  ? {
                      "--shuffle-offset": `calc(${Math.max(-5, Math.min(5, team.previousRank - team.rank)) * 38} * 100cqw / 960)`,
                    }
                  : {}),
              } as CSSProperties
            }
          >
            <b aria-hidden="true">
              <span className="score-value" data-score-id={team.id}>
                {team.score.toLocaleString()}
              </span>
              <small> pts</small>
            </b>
            <div className="ranking-meter">
              <div className="score-bar-track" aria-hidden="true">
                <div className="score-bar-fill" />
              </div>
              <span className="ranking-label" title={team.name}>
                <TeamAvatar avatar={team.avatar} role={role} />
                {team.rank <= 3 && (
                  <span
                    className={`rank-medal medal-${team.rank}`}
                    aria-hidden="true"
                  >
                    {team.rank}
                  </span>
                )}
                <strong>
                  {team.name}
                  {times?.[team.id] && (
                    <small className="standing-time">{times[team.id]}</small>
                  )}
                </strong>
              </span>
            </div>
          </div>
        ),
      )}
    </div>
  );
}
