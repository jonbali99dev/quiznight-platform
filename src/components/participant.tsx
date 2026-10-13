"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Coffee,
  Plus,
  Trash2,
} from "lucide-react";
import { api, ensurePlayer } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { Brand, Countdown, Notice } from "./ui";
import { SlideView } from "./slide-view";
import { Media } from "./media";
import type { PublicSlide, SessionState } from "@/lib/model";
function Answer({
  slide,
  state,
  refresh,
}: {
  slide: PublicSlide;
  state: SessionState;
  refresh: () => Promise<void>;
}) {
  const [selected, setSelected] = useState<number | null>(null),
    [allocation, setAllocation] = useState<number[]>(
      slide.options.map(() => 0),
    ),
    [busy, setBusy] = useState(false),
    [submitted, setSubmitted] = useState(false),
    [error, setError] = useState(""),
    [draftReady, setDraftReady] = useState(false),
    [expired, setExpired] = useState(false);
  const saved = state.myAnswers.find((r) => r.slide_id === slide.id),
    locked = Boolean(saved) || submitted;
  const sum = allocation.reduce((a, b) => a + b, 0);
  const allocationMode =
    slide.kind === "preference" && slide.preferenceMode === "allocation";
  const open =
    state.phase === "answering" && state.status === "live" && !expired;
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api(
        "answer",
        {
          id: state.id,
          attempt: state.attempt,
          slideId: slide.id,
          answer: allocationMode ? allocation : selected,
        },
        "player",
      );
      setSubmitted(true);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const stored = localStorage.getItem(
      `quiz-draft:${state.id}:${slide.id}:${state.attempt}`,
    );
    if (stored) {
      try {
        const value = JSON.parse(stored);
        if (typeof value.selected === "number") setSelected(value.selected);
        if (
          Array.isArray(value.allocation) &&
          value.allocation.length === slide.options.length
        )
          setAllocation(value.allocation);
      } catch {}
    }
    setDraftReady(true);
  }, [state.id, slide.id, state.attempt, slide.options.length]);
  useEffect(() => {
    if (draftReady)
      localStorage.setItem(
        `quiz-draft:${state.id}:${slide.id}:${state.attempt}`,
        JSON.stringify({ selected, allocation }),
      );
  }, [selected, allocation, state.id, slide.id, state.attempt, draftReady]);
  useEffect(() => {
    if (!state.deadline) return;
    const remaining =
      new Date(state.deadline).getTime() - new Date(state.serverTime).getTime();
    const timer = setTimeout(() => setExpired(true), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [state.deadline, state.serverTime]);
  return (
    <section className="phone-question">
      <span className="eyebrow">
        {slide.segment} ·{" "}
        {slide.kind === "preference" ? "YOUR FAVOURITE" : "BACK YOURSELF"}
      </span>
      <h1>{slide.title}</h1>
      {slide.body && <p>{slide.body}</p>}
      {slide.image && (
        <Media image={slide.image} alt={slide.title} role="player" />
      )}
      <div className="phone-options">
        {slide.options.map((o, i) =>
          allocationMode ? (
            <label key={i} className="allocation-option">
              <span>{o}</span>
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                aria-label={`Points for ${o}`}
                disabled={!open || locked}
                value={
                  Array.isArray(saved?.answer) ? saved.answer[i] : allocation[i]
                }
                onChange={(e) =>
                  setAllocation(
                    allocation.map((v, n) =>
                      n === i ? Number(e.target.value) : v,
                    ),
                  )
                }
              />
            </label>
          ) : (
            <button
              key={i}
              disabled={!open || locked}
              onClick={() => setSelected(i)}
              className={`${(saved ? saved.answer === i : selected === i) ? "selected" : ""} ${state.phase === "revealed" && slide.correct?.includes(i) ? "correct" : ""}`}
            >
              <b>{String.fromCharCode(65 + i)}</b>
              <span>{o}</span>
              {(saved ? saved.answer === i : selected === i) && (
                <Check size={20} />
              )}
            </button>
          ),
        )}
      </div>
      {allocationMode && (
        <p className="allocation-total">
          {sum} / 100 points allocated
          {slide.kind === "preference" && (
            <small>
              One team submission. Four players can contribute 25 points each.
            </small>
          )}
        </p>
      )}
      {error && <Notice>{error}</Notice>}
      {locked ? (
        <div className="answer-confirmed">
          <CheckCircle2 size={22} />
          <span>
            Answer received.
            {state.phase === "revealed" &&
            saved?.points != null &&
            slide.kind === "question"
              ? ` ${saved.points.toLocaleString()} points.`
              : " Sit tight for the reveal."}
          </span>
        </div>
      ) : (
        <button
          className="button primary wide"
          disabled={
            busy ||
            !open ||
            (allocationMode
              ? sum !== 100 ||
                allocation.some((n) => !Number.isInteger(n) || n < 0)
              : selected === null)
          }
          onClick={() => void submit()}
        >
          {busy
            ? "Sending…"
            : open
              ? "Lock in your answer"
              : state.phase === "ready"
                ? "Waiting for the host"
                : "Answering is closed"}
          <ArrowRight size={18} />
        </button>
      )}
      {open && (
        <p className="small muted">
          Your first submitted answer is final. Keep this page open.
        </p>
      )}
      {slide.kind === "preference" && (
        <p className="small muted">
          This vote does not affect your competition score.
        </p>
      )}
    </section>
  );
}
function Playing({ id, onLeave }: { id: string; onLeave: () => void }) {
  const { state, error, connected, refresh } = useSession(id, "player");
  if (!state)
    return (
      <div className="phone-shell">
        <Brand />
        <h2>Finding your place…</h2>
        {error && <Notice>{error}</Notice>}
        <button className="text-button" onClick={onLeave}>
          Back to joining
        </button>
      </div>
    );
  const s = state;
  const questions = s.roundSlides.length ? s.roundSlides : [s.slide];
  return (
    <main className="phone-shell">
      <header className="phone-header">
        <Brand />
        <span className={`connection ${connected ? "online" : ""}`}>
          {connected ? "Live" : "Reconnecting"}
        </span>
      </header>
      <div className="phone-team">
        <strong>{s.entry?.name}</strong>
        <span>{s.code}</span>
      </div>
      {error && <Notice>{error} Your last confirmed answer is kept.</Notice>}
      {s.phase === "answering" && (
        <div className="phone-timer">
          <span>Make it count.</span>
          <Countdown deadline={s.deadline} serverTime={s.serverTime} />
        </div>
      )}
      {s.status === "finished" ? (
        <>
          <div className="phone-celebration">✳</div>
          <h1>What a night.</h1>
          <p>Thanks for being part of it.</p>
          <SlideView
            role="player"
            slide={{
              ...s.slide,
              kind: "leaderboard",
              title: "Final standings",
            }}
            standings={s.standings}
          />
        </>
      ) : s.status === "lobby" ? (
        <div className="phone-waiting">
          <Coffee size={64} strokeWidth={1.2} />
          <span className="eyebrow">YOU’RE IN GOOD COMPANY</span>
          <h1>You’re in.</h1>
          <p>
            The host will kick things off shortly.
            <br />
            Keep this page open and enjoy your coffee.
          </p>
        </div>
      ) : ["question", "preference"].includes(s.slide.kind) ? (
        questions.map((slide) => (
          <Answer
            key={`${s.attempt ?? "ready"}:${slide.id}`}
            slide={slide}
            state={s}
            refresh={refresh}
          />
        ))
      ) : (
        <SlideView
          role="player"
          slide={s.slide}
          standings={s.phase === "revealed" ? s.standings : []}
        />
      )}
      <footer className="phone-footer">
        SLURPSUP · COME FOR THE COFFEE, STAY FOR THE COMPANY.
      </footer>
    </main>
  );
}
export function Participant() {
  const [code, setCode] = useState(""),
    [name, setName] = useState(""),
    [players, setPlayers] = useState([""]),
    [solo, setSolo] = useState(false),
    [id, setId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("code");
    if (q) setCode(q.toUpperCase());
    const saved = localStorage.getItem("quiz-current-session");
    if (
      saved &&
      (!q || localStorage.getItem("quiz-current-code") === q.toUpperCase())
    )
      setId(saved);
  }, []);
  async function join() {
    setBusy(true);
    setError("");
    try {
      await ensurePlayer();
      const r = await api<{ id: string }>(
        "join",
        {
          code,
          name,
          players: solo ? [] : players.map((p) => p.trim()).filter(Boolean),
        },
        "player",
      );
      localStorage.setItem("quiz-current-session", r.id);
      localStorage.setItem("quiz-current-code", code.toUpperCase());
      setId(r.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (id)
    return (
      <Playing
        id={id}
        onLeave={() => {
          localStorage.removeItem("quiz-current-session");
          setId("");
        }}
      />
    );
  return (
    <main className="join-page">
      <Brand />
      <div className="join-intro">
        <span className="eyebrow">GOOD COFFEE. GOOD COMPANY.</span>
        <h1>
          A little friendly
          <br />
          competition<span className="purple">.</span>
        </h1>
        <p>Grab your people. Pick a name. You’re almost in.</p>
      </div>
      <form
        className="join-form stack"
        onSubmit={(e) => {
          e.preventDefault();
          void join();
        }}
      >
        <label>
          Event code
          <input
            className="code-input"
            required
            maxLength={6}
            minLength={6}
            placeholder="ABC123"
            value={code}
            onChange={(e) =>
              setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))
            }
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={solo}
            onChange={(e) => setSolo(e.target.checked)}
          />
          I’m joining a solo competition
        </label>
        <label>
          {solo ? "Your name / nickname" : "Team name"}
          <input
            required
            maxLength={60}
            value={name}
            placeholder={
              solo ? "What should we call you?" : "The Bean Team, perhaps?"
            }
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {!solo && (
          <>
            <label>Who’s on your team?</label>
            {players.map((p, i) => (
              <div className="player-name" key={i}>
                <input
                  required={i === 0}
                  maxLength={60}
                  placeholder={`Player ${i + 1}`}
                  aria-label={`Player ${i + 1}`}
                  value={p}
                  onChange={(e) =>
                    setPlayers(
                      players.map((v, n) => (n === i ? e.target.value : v)),
                    )
                  }
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`Remove player ${i + 1}`}
                  disabled={players.length === 1}
                  onClick={() => setPlayers(players.filter((_, n) => n !== i))}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="text-button"
              disabled={players.length >= 12}
              onClick={() => setPlayers([...players, ""])}
            >
              <Plus size={16} />
              Add a player
            </button>
            <p className="small muted">
              One phone submits answers for the whole team.
            </p>
          </>
        )}
        {error && <Notice>{error}</Notice>}
        <button className="button primary wide" disabled={busy}>
          {busy ? "Joining…" : "Let’s do this"}
          <ArrowRight size={18} />
        </button>
      </form>
      <footer className="phone-footer">MADE FOR THE SLURPSUP COMMUNITY.</footer>
    </main>
  );
}
