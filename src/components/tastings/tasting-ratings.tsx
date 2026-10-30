"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { ratingTotals } from "@/lib/tasting-questions";
import type { TastingState } from "@/lib/tasting";

type RatingContext = {
  enabled: boolean;
  negativeEnabled: boolean;
  ratings: Record<string, number>;
  change: (id: string, delta: number) => void;
  locked: boolean;
  ready: boolean;
  markSubmitted: () => void;
};
const RatingsContext = createContext<RatingContext | null>(null);
export function useRatings() {
  const context = useContext(RatingsContext);
  if (!context) throw Error("Ratings must be inside the tasting form");
  return context;
}
export function RatingControls({ id, label }: { id: string; label: string }) {
  const context = useRatings();
  if (!context.enabled) return null;
  const value = context.ratings[id] || 0,
    totals = ratingTotals(context.ratings);
  return (
    <div className="coffee-rating" aria-label={`Rating for sample ${label}`}>
      <button
        type="button"
        aria-label={`Upvote sample ${label}`}
        disabled={
          context.locked ||
          !context.ready ||
          value >= 3 ||
          (value >= 0 && totals.positive >= 6)
        }
        onClick={() => context.change(id, 1)}
      >
        <ArrowUp size={18} />
      </button>
      <strong aria-live="polite">{value > 0 ? `+${value}` : value}</strong>
      <button
        type="button"
        aria-label={
          context.negativeEnabled
            ? `Downvote sample ${label}`
            : `Remove favourite point from sample ${label}`
        }
        disabled={
          context.locked ||
          !context.ready ||
          value <= (context.negativeEnabled ? -3 : 0) ||
          (value <= 0 && totals.negative >= 6)
        }
        onClick={() => context.change(id, -1)}
      >
        <ArrowDown size={18} />
      </button>
    </div>
  );
}
export function RatingsProvider({
  state,
  storagePrefix,
  children,
}: {
  state: TastingState;
  storagePrefix: string;
  children: React.ReactNode;
}) {
  const [ratings, setRatings] = useState<Record<string, number>>({}),
    [ready, setReady] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [bubble, setBubble] = useState<{ text: string; count: number } | null>(
      null,
    );
  const sequence = useRef(0),
    key = `${storagePrefix}-ratings:${state.id}:${state.entry?.id || "preview"}`;
  useEffect(() => {
    setReady(false);
    try {
      // Migrate drafts from the former standalone ratings UI.
      const raw = JSON.parse(
        localStorage.getItem(key) ||
          localStorage.getItem(
            `tasting-ratings:${state.id}:${state.entry?.id || "preview"}`,
          ) ||
          "{}",
      );
      const restored =
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? (Object.fromEntries(
              Object.entries(raw).filter(
                ([id, v]) =>
                  state.config.samples.some((s) => s.id === id) &&
                  typeof v === "number" &&
                  Number.isInteger(v) &&
                  v >= (state.config.negativeRatings === false ? 0 : -3) &&
                  v <= 3,
              ),
            ) as Record<string, number>)
          : {};
      const used = ratingTotals(restored);
      setRatings(used.positive <= 6 && used.negative <= 6 ? restored : {});
    } catch {
      setRatings({});
    }
    setReady(true);
  }, [
    key,
    state.id,
    state.entry?.id,
    state.config.samples,
    state.config.negativeRatings,
  ]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(ratings));
      } catch {}
  }, [key, ready, ratings]);
  useEffect(() => {
    if (!bubble) return;
    const timer = setTimeout(() => setBubble(null), 2600);
    return () => clearTimeout(timer);
  }, [bubble]);
  const locked =
    Boolean(state.entry?.submittedAt || state.ratedAt) ||
    submitted ||
    state.status !== "open" ||
    Boolean(
      state.deadline &&
      Date.parse(state.deadline) <= Date.parse(state.serverTime),
    );
  const actual = state.ratedAt ? state.myRatings || {} : ratings;
  return (
    <RatingsContext.Provider
      value={{
        enabled: Boolean(state.config.ratings),
        negativeEnabled: state.config.negativeRatings !== false,
        ratings: state.config.ratings ? actual : {},
        ready,
        locked,
        markSubmitted: () => setSubmitted(true),
        change: (id, delta) => {
          if (locked || !ready || !state.config.ratings) return;
          const next = {
            ...ratings,
            [id]: Math.max(
              state.config.negativeRatings === false ? 0 : -3,
              Math.min(3, (ratings[id] || 0) + delta),
            ),
          };
          const used = ratingTotals(next);
          if (used.positive > 6 || used.negative > 6) return;
          setRatings(next);
          const positive = delta > 0,
            left = 6 - (positive ? used.positive : used.negative);
          const count = ++sequence.current;
          setBubble({
            count,
            text:
              left === 0
                ? `All ${positive ? "positive" : "negative"} points allocated!`
                : positive && count % 2 === 0
                  ? `${left} ${left === 1 ? "point" : "points"} left to share the love!`
                  : `${left} more ${positive ? "positive" : "negative"} ${left === 1 ? "point" : "points"} to distribute!`,
          });
        },
      }}
    >
      {children}
      <div className="rating-feedback" role="status" aria-live="polite">
        {bubble && <span key={bubble.count}>{bubble.text}</span>}
      </div>
    </RatingsContext.Provider>
  );
}
