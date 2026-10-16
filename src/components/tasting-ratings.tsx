"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { api } from "@/lib/supabase";
import { ratingTotals } from "@/lib/tasting-questions";
import type { TastingState } from "@/lib/tasting";
import { Modal, Notice } from "./ui";
const RatingsContext = createContext<{
  ratings: Record<string, number>;
  change: (id: string, delta: number) => void;
  locked: boolean;
} | null>(null);
export function RatingControls({ id, label }: { id: string; label: string }) {
  const context = useContext(RatingsContext);
  if (!context) return null;
  const value = context.ratings[id] || 0,
    totals = ratingTotals(context.ratings);
  return (
    <div className="coffee-rating" aria-label={`Rating for sample ${label}`}>
      <button
        type="button"
        aria-label={`Upvote sample ${label}`}
        disabled={
          context.locked || value >= 3 || (value >= 0 && totals.positive >= 6)
        }
        onClick={() => context.change(id, 1)}
      >
        <ArrowUp size={18} />
      </button>
      <strong aria-live="polite">{value > 0 ? `+${value}` : value}</strong>
      <button
        type="button"
        aria-label={`Downvote sample ${label}`}
        disabled={
          context.locked || value <= -3 || (value <= 0 && totals.negative >= 6)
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
  refresh,
  preview,
  children,
}: {
  state: TastingState;
  refresh: () => Promise<void>;
  preview: boolean;
  children: React.ReactNode;
}) {
  const [ratings, setRatings] = useState<Record<string, number>>({}),
    [ready, setReady] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const sending = useRef(false),
    key = `tasting-ratings:${state.id}:${state.entry?.id || "preview"}`;
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      if (raw && typeof raw === "object" && !Array.isArray(raw))
        setRatings(
          Object.fromEntries(
            Object.entries(raw).filter(
              ([id, v]) =>
                state.config.samples.some((s) => s.id === id) &&
                typeof v === "number" &&
                Number.isInteger(v) &&
                v >= -3 &&
                v <= 3,
            ),
          ) as Record<string, number>,
        );
    } catch {}
    setReady(true);
  }, [key, state.config.samples]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(ratings));
      } catch {}
  }, [key, ready, ratings]);
  const locked =
    Boolean(state.ratedAt) ||
    submitted ||
    state.status !== "open" ||
    Boolean(
      state.deadline &&
      Date.parse(state.deadline) <= Date.parse(state.serverTime),
    );
  const actual = state.ratedAt ? state.myRatings || {} : ratings,
    totals = ratingTotals(actual);
  async function submit() {
    if (locked || sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      if (!preview)
        await api("tasting_rate", { id: state.id, ratings }, "player");
      setSubmitted(true);
      setReview(false);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
      sending.current = false;
    }
  }
  if (!state.config.ratings) return children;
  return (
    <RatingsContext.Provider
      value={{
        ratings: actual,
        locked: locked || busy,
        change: (id, delta) =>
          setRatings((current) => {
            const next = {
              ...current,
              [id]: Math.max(-3, Math.min(3, (current[id] || 0) + delta)),
            };
            const used = ratingTotals(next);
            return used.positive <= 6 && used.negative <= 6 ? next : current;
          }),
      }}
    >
      <div className="rating-budget">
        <b>Coffee ratings</b>
        <span>
          +{totals.positive}/6 · −{totals.negative}/6
        </span>
      </div>
      {children}
      <section className="tasting-panel">
        <h2>Coffee ratings</h2>
        <p className="small muted">
          Up to 6 positive and 6 negative points, at most 3 per sample. Separate
          from quiz points.
        </p>
        {error && <Notice>{error}</Notice>}
        {state.ratedAt || submitted ? (
          <Notice>Ratings received.</Notice>
        ) : state.status === "open" ? (
          <button
            className="button secondary"
            disabled={busy || !ready || locked}
            onClick={() => setReview(true)}
          >
            Submit coffee ratings
          </button>
        ) : (
          <p className="small muted">Ratings are closed.</p>
        )}
      </section>
      {review && (
        <Modal
          title="Submit coffee ratings?"
          onClose={() => {
            if (!busy) setReview(false);
          }}
        >
          <div className="stack">
            <p>
              You’ve used {totals.positive} positive and {totals.negative}{" "}
              negative points. These ratings will be final.
            </p>
            <button
              className="button primary"
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy ? "Submitting…" : "Confirm ratings"}
            </button>
          </div>
        </Modal>
      )}
    </RatingsContext.Provider>
  );
}
