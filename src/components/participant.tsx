"use client";
import { eventThemeProps } from "@/lib/event-themes";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Coffee,
  Plus,
  Trash2,
} from "lucide-react";
import { api, client, ensurePlayer } from "@/lib/supabase";
import { compactPhoto } from "@/lib/image-upload";
import { useSession } from "@/lib/use-session";
import { Brand, Countdown, Notice } from "./ui";
import {
  PhoneQuestion,
  PhoneWaiting,
  PhoneOutcome,
  PhoneStandings,
} from "./phone-question";
import type { PublicSlide, SessionState } from "@/lib/model";
import { AvatarPicker, TeamAvatar } from "./team-avatar";
import { ResultsMarker, ResponseCounter } from "./live-progress";
import { SpecialParticipant } from "./special-rounds";
import { TastingParticipant } from "./tastings/tasting-participant";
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
    state.phase === "answering" &&
    state.status === "live" &&
    !expired &&
    state.entry?.eligible !== false;
  const sending = useRef(false);
  async function submit(choice?: number) {
    if (sending.current || locked || !open) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      await api(
        "answer",
        {
          id: state.id,
          attempt: state.attempt,
          slideId: slide.id,
          answer: allocationMode ? allocation : (choice ?? selected),
        },
        "player",
      );
      setSubmitted(true);
    } catch (e) {
      setError((e as Error).message);
      await refresh();
    } finally {
      setBusy(false);
      sending.current = false;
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
  if (
    locked &&
    ["question", "map"].includes(slide.kind) &&
    state.phase !== "revealed"
  )
    return <PhoneWaiting />;
  if (state.phase === "revealed" && ["question", "map"].includes(slide.kind))
    return <PhoneOutcome slide={slide} points={saved?.points} />;
  return (
    <PhoneQuestion
      slide={slide}
      mapDisabled={!open || locked || busy}
      onMapChoose={(i) => {
        setSelected(i);
        void submit(i);
      }}
    >
      {state.phase === "countdown" && <p>Get ready…</p>}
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
                disabled={!open || locked || busy}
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
              disabled={!open || locked || busy}
              onClick={() => {
                setSelected(i);
                void submit(i);
              }}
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
          <span>Vote received.</span>
        </div>
      ) : allocationMode ? (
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
      ) : (
        <p className="small muted">
          {busy
            ? "Sending…"
            : open
              ? "Tap an answer to submit."
              : state.phase === "ready"
                ? "Waiting for the host"
                : state.phase === "countdown"
                  ? ""
                  : "Answering is closed"}
        </p>
      )}
      {open && (
        <p className="small muted">
          Your first submitted answer is final. Keep this page open.
        </p>
      )}
      {slide.kind === "preference" && (
        <section className="live-votes">
          <h3>Live votes</h3>
          {slide.options.map((o, i) => (
            <div key={i}>
              <span>{o}</span>
              <strong>
                {state.results?.find((r) => r.option === i)?.total || 0}
              </strong>
            </div>
          ))}
        </section>
      )}
      {slide.kind === "preference" && (
        <p className="small muted">
          This vote does not affect your competition score.
        </p>
      )}
    </PhoneQuestion>
  );
}
function Playing({ id, onLeave }: { id: string; onLeave: () => void }) {
  const { state, error, connected, refresh } = useSession(id, "player");
  if (!state)
    return (
      <div className="phone-shell">
        <Brand linked={false} />
        <h2>Connecting…</h2>
        {error && <Notice>{error}</Notice>}
        <button className="text-button" onClick={onLeave}>
          Back to joining
        </button>
      </div>
    );
  const s = state;
  if (error?.includes("Join this event"))
    return (
      <main className="phone-shell">
        <Brand linked={false} />
        <Notice>This team has moved to another device.</Notice>
        <button className="button secondary" onClick={onLeave}>
          Back to joining
        </button>
      </main>
    );
  const questions = s.roundSlides.length ? s.roundSlides : [s.slide];
  const waitingForReveal =
    ["question", "map"].includes(s.slide.kind) &&
    s.phase !== "revealed" &&
    questions.every((q) => s.myAnswers.some((a) => a.slide_id === q.id));
  return (
    <main
      className="phone-shell event-themed"
      {...eventThemeProps(s.settings?.eventTheme)}
      data-motion={s.settings?.motion}
    >
      <header className="phone-header">
        <Brand linked={false} />
        <span className={`connection ${connected ? "online" : ""}`}>
          {connected ? "Live" : "Reconnecting"}
        </span>
      </header>
      <div className="phone-team">
        <TeamAvatar avatar={s.entry?.avatar} />
        <strong>{s.entry?.name}</strong>
        <span>{s.code}</span>
      </div>
      {s.entry?.eligible === false && s.phase === "answering" && (
        <Notice>You’ll join from the next question.</Notice>
      )}
      {["answering", "celebrating", "revealing"].includes(s.phase) && (
        <ResponseCounter state={s} />
      )}
      <ResultsMarker state={s} />
      {error && <Notice>{error} Your last confirmed answer is kept.</Notice>}
      {["answering", "countdown"].includes(s.phase) && (
        <div className="phone-timer">
          <span>
            {s.phase === "countdown" ? "Get ready" : "Time remaining"}
          </span>
          <Countdown
            deadline={s.phase === "countdown" ? s.openedAt : s.deadline}
            serverTime={s.serverTime}
          />
        </div>
      )}
      {s.status === "finished" ? (
        <PhoneQuestion
          slide={{ ...s.slide, kind: "leaderboard", title: "Final standings" }}
        >
          <PhoneStandings standings={s.standings} />
        </PhoneQuestion>
      ) : s.status === "lobby" ? (
        <div className="phone-waiting">
          <Coffee size={64} strokeWidth={1.2} />

          <h1>Joined</h1>
          <p>
            Waiting for the host.
            <br />
            Keep this page open.
          </p>
        </div>
      ) : s.slide.kind === "leaderboard" ? (
        <PhoneQuestion slide={s.slide}>
          <PhoneStandings
            standings={s.phase === "revealed" ? s.standings : []}
          />
        </PhoneQuestion>
      ) : [
          "form",
          "form-reveal",
          "round-results",
          "pour-submit",
          "pour-vote",
          "pour-results",
        ].includes(s.slide.kind) ? (
        <SpecialParticipant
          key={`${s.slide.id}:${s.round?.id || "ready"}`}
          state={s}
          refresh={refresh}
        />
      ) : waitingForReveal ? (
        <section className="phone-waiting">
          <CheckCircle2 size={40} />
          <h2>Answer received</h2>
          <p>Waiting for the host to reveal the result.</p>
        </section>
      ) : ["question", "map", "preference"].includes(s.slide.kind) ? (
        questions.map((slide) => (
          <Answer
            key={`${s.attempt ?? "ready"}:${slide.id}`}
            slide={slide}
            state={s}
            refresh={refresh}
          />
        ))
      ) : (
        <PhoneQuestion slide={s.slide}>
          {s.slide.kind === "join" && <p>You’re in. Follow along here.</p>}
        </PhoneQuestion>
      )}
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
  const [avatar, setAvatar] = useState("character-coffee");
  const [photo, setPhoto] = useState<Blob | null>(null),
    [photoUrl, setPhotoUrl] = useState(""),
    [preparingPhoto, setPreparingPhoto] = useState(false);
  useEffect(() => {
    if (!photo) {
      setPhotoUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const [recovery, setRecovery] = useState("");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("code");
    const recoverToken = new URLSearchParams(window.location.search).get(
      "recovery",
    );
    if (recoverToken) {
      setRecovery(recoverToken);
      window.history.replaceState(
        null,
        "",
        `/join?code=${encodeURIComponent(q || "")}`,
      );
    }
    if (q) setCode(q.toUpperCase());
    const saved = localStorage.getItem("quiz-current-session");
    if (
      !recoverToken &&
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
      const r = await api<{ id: string; entry: string }>(
        recovery ? "recover" : "join",
        {
          code,
          name,
          avatar,
          token: recovery,
          players: solo ? [] : players.map((p) => p.trim()).filter(Boolean),
        },
        "player",
      );
      if (photo && !recovery) {
        const path = `${r.id}/${r.entry}/avatar.webp`;
        const { error } = await client("player")
          .storage.from("quiz-team-media")
          .upload(path, photo, {
            contentType: "image/webp",
            upsert: true,
            cacheControl: "3600",
          });
        if (error)
          throw new Error(
            `Team joined; photo upload failed. Try joining again. ${error.message}`,
          );
        await api(
          "set_avatar",
          { id: r.id, avatar: `team-media:${path}` },
          "player",
        );
      }
      localStorage.setItem("quiz-current-session", r.id);
      localStorage.setItem("quiz-current-code", code.toUpperCase());
      setId(r.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (/^T[0-9A-F]{5}$/.test(code))
    return <TastingParticipant key={code} code={code} />;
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
      <Brand linked={false} />
      <div className="join-intro">
        <h1>Join the game</h1>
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
        {recovery ? (
          <Notice>
            Move your team to this phone. Your name, character, answers and
            points will come with you.
          </Notice>
        ) : (
          <>
            <AvatarPicker value={avatar} onChange={setAvatar} />
            <label className="upload-button">
              {preparingPhoto ? "Preparing photo…" : "Or add a team photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={preparingPhoto}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  setPreparingPhoto(true);
                  setError("");
                  void compactPhoto(file, 256, 45000)
                    .then(setPhoto)
                    .catch((e: Error) => setError(e.message))
                    .finally(() => setPreparingPhoto(false));
                }}
              />
            </label>
            {photoUrl && (
              <div className="team-photo-preview">
                <img src={photoUrl} alt="Your team photo" />
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setPhoto(null)}
                >
                  Remove photo
                </button>
              </div>
            )}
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
                      onClick={() =>
                        setPlayers(players.filter((_, n) => n !== i))
                      }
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
          </>
        )}
        {error && <Notice>{error}</Notice>}
        <button
          className="button primary wide"
          disabled={busy || preparingPhoto}
        >
          {busy
            ? "Joining…"
            : recovery
              ? "Move team to this phone"
              : "Join game"}
          <ArrowRight size={18} />
        </button>
      </form>
    </main>
  );
}
