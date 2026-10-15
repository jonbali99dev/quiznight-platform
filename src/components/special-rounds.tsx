"use client";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { PublicSlide, RoundState, SessionState } from "@/lib/model";
import { api, client } from "@/lib/supabase";
import { compactPhoto } from "@/lib/image-upload";
import { Media } from "./media";
import { PhoneQuestion, PhoneStandings, PhoneWaiting } from "./phone-question";
import { Notice } from "./ui";
import { Standings } from "./standings";
import { chartPalette } from "@/lib/chart-style";

export function RoundVenue({
  slide,
  round,
  settings,
  role,
  revealed,
}: {
  slide: PublicSlide;
  round?: RoundState | null;
  settings: SessionState["settings"];
  role: "host" | "player" | "display";
  revealed: boolean;
}) {
  if (slide.kind === "form")
    return (
      <div className="round-stage-info">
        <strong>{slide.formItems?.length || 0} samples</strong>
        <p>Complete the form on your phone.</p>
      </div>
    );
  if (slide.kind === "round-results")
    return (
      <Standings
        standings={round?.standings || []}
        revealed={revealed}
        animate
        palette={chartPalette(settings)}
        motion={settings?.motion}
        role={role}
      />
    );
  if (slide.kind === "form-reveal")
    return revealed ? (
      <div
        className="form-answer-grid"
        style={{ "--item-count": round?.items?.length || 1 } as CSSProperties}
      >
        {round?.items?.map((item) => (
          <div key={item.id}>
            <strong>{item.title}</strong>
            <span>
              {item.correct === undefined ? "" : item.options[item.correct]}
            </span>
            <small>{item.points.toLocaleString()} pts</small>
          </div>
        ))}
      </div>
    ) : (
      <p>Answers locked. Ready for the reveal.</p>
    );
  const scores = new Map(round?.standings.map((row) => [row.id, row]));
  const gallery = [...(round?.gallery || [])].sort((a, b) =>
    revealed
      ? (scores.get(a.entryId)?.rank || 99) -
        (scores.get(b.entryId)?.rank || 99)
      : a.number - b.number,
  );
  if (!gallery.length)
    return (
      <div className="round-stage-info">
        <strong>One pour. One photo.</strong>
        <p>Upload your team’s pour on your phone.</p>
      </div>
    );
  return (
    <div
      className={`pour-gallery ${revealed ? "pour-revealed" : ""}`}
      style={
        {
          "--pour-columns": Math.ceil(Math.sqrt((gallery.length * 16) / 9)),
        } as CSSProperties
      }
    >
      {gallery.map((photo, i) => (
        <div
          className="pour-card"
          key={photo.entryId}
          style={
            { animationDelay: `${Math.min(i, 24) * 100}ms` } as CSSProperties
          }
        >
          <Media image={photo.image} alt={`Pour ${photo.number}`} role={role} />
          <div>
            <b>
              {revealed
                ? `#${scores.get(photo.entryId)?.rank || i + 1}`
                : photo.number}
            </b>
            <span>{revealed ? scores.get(photo.entryId)?.name : ""}</span>
            {revealed && (
              <strong>
                {scores.get(photo.entryId)?.score.toLocaleString()} pts
              </strong>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SpecialParticipant({
  state,
  refresh,
  onSave,
  onPhoto,
}: {
  state: SessionState;
  refresh: () => Promise<void>;
  onSave?: (action: string, payload: Record<string, unknown>) => Promise<void>;
  onPhoto?: (file: File) => Promise<string>;
}) {
  const round = state.round,
    slide = state.slide;
  const [answers, setAnswers] = useState<number[]>([]),
    [choices, setChoices] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [submitted, setSubmitted] = useState(false);
  const sending = useRef(false);
  const storageKey = `round-draft:${state.id}:${slide.roundId}:${state.entry?.id}`;
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
      if (Array.isArray(stored.answers)) setAnswers(stored.answers);
      if (Array.isArray(stored.choices)) setChoices(stored.choices);
    } catch {}
  }, [storageKey]);
  const open = state.phase === "answering" && state.entry?.eligible !== false;
  const items = slide.formItems || round?.items || [];
  const required = Math.min(
    3,
    (round?.gallery || []).filter((p) => p.entryId !== state.entry?.id).length,
  );
  function draft(nextAnswers: number[], nextChoices: string[]) {
    setAnswers(nextAnswers);
    setChoices(nextChoices);
    localStorage.setItem(
      storageKey,
      JSON.stringify({ answers: nextAnswers, choices: nextChoices }),
    );
  }
  async function save(action: string, payload: Record<string, unknown>) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      if (onSave) await onSave(action, payload);
      else await api(action, { id: state.id, ...payload }, "player");
      setSubmitted(true);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      sending.current = false;
    }
  }
  if (["round-results", "form-reveal", "pour-results"].includes(slide.kind))
    return (
      <PhoneQuestion slide={slide}>
        {state.phase !== "revealed" ? (
          <PhoneWaiting />
        ) : (
          <>
            <PhoneStandings standings={round?.standings || []} />
            {round?.kind === "form" &&
              round.items?.map((item, i) => (
                <div className="form-phone-result" key={item.id}>
                  <strong>{item.title}</strong>
                  <p>
                    {item.correct === undefined
                      ? ""
                      : item.options[item.correct]}
                  </p>
                  <small>
                    {round.myForm?.[i] === item.correct
                      ? `+${item.points} points`
                      : "0 points"}
                  </small>
                </div>
              ))}
            {round?.kind === "pour" && (
              <RoundVenue
                slide={slide}
                round={round}
                settings={state.settings}
                role="player"
                revealed
              />
            )}
          </>
        )}
      </PhoneQuestion>
    );
  if (slide.kind === "form" && (round?.submitted || submitted))
    return <PhoneWaiting />;
  return (
    <PhoneQuestion slide={slide}>
      {error && <Notice>{error}</Notice>}
      {slide.kind === "form" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save("round_submit", { answers });
          }}
        >
          {items.map((item, i) => (
            <fieldset className="sensory-question" key={item.id}>
              <legend>
                {i + 1}. {item.title}
                <small>{item.points} pts</small>
              </legend>
              {item.options.map((option, j) => (
                <label key={j}>
                  <input
                    type="radio"
                    name={item.id}
                    required
                    checked={answers[i] === j}
                    disabled={!open || busy}
                    onChange={() => {
                      const next = items.map((_, n) => answers[n] ?? -1);
                      next[i] = j;
                      draft(next, choices);
                    }}
                  />
                  {option}
                </label>
              ))}
            </fieldset>
          ))}
          <button
            className="button primary wide"
            disabled={
              !open ||
              busy ||
              items.some(
                (_, i) => !Number.isInteger(answers[i]) || answers[i] < 0,
              )
            }
          >
            {busy ? "Saving…" : "Submit all answers"}
          </button>
        </form>
      )}
      {slide.kind === "pour-submit" &&
        (round?.submitted || submitted ? (
          <>
            <p>Photo received.</p>
            {round?.myPhoto && (
              <Media image={round.myPhoto} alt="Your pour" role="player" />
            )}
          </>
        ) : (
          <label className="upload-button">
            {busy ? "Preparing and uploading…" : "Upload your pour photo"}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={!open || busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || sending.current) return;
                sending.current = true;
                setBusy(true);
                setError("");
                void (async () => {
                  try {
                    if (onPhoto && onSave) {
                      const image = await onPhoto(file);
                      await onSave("round_submit", { photo: image });
                      setSubmitted(true);
                      return;
                    }
                    const blob = await compactPhoto(file);
                    const path = `${state.id}/${state.entry!.id}/${slide.roundId}.webp`;
                    const { error } = await client("player")
                      .storage.from("quiz-team-media")
                      .upload(path, blob, {
                        contentType: "image/webp",
                        upsert: true,
                        cacheControl: "3600",
                      });
                    if (error) throw error;
                    await api(
                      "round_submit",
                      { id: state.id, photo: `team-media:${path}` },
                      "player",
                    );
                    setSubmitted(true);
                    await refresh();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    sending.current = false;
                    setBusy(false);
                  }
                })();
              }}
            />
          </label>
        ))}
      {slide.kind === "pour-vote" && (
        <>
          <div className="phone-pour-gallery">
            {round?.gallery.map((photo) => (
              <div key={photo.entryId}>
                <Media
                  image={photo.image}
                  alt={`Pour ${photo.number}`}
                  role="player"
                />
                <b>
                  {photo.number}
                  {photo.entryId === state.entry?.id ? " · Your pour" : ""}
                </b>
              </div>
            ))}
          </div>
          {round?.ballot?.length || submitted ? (
            <p>Ranked vote received.</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save("round_vote", {
                  choices: choices.slice(0, required),
                });
              }}
            >
              {Array.from({ length: required }, (_, i) => (
                <label key={i}>
                  {
                    [
                      "1st choice · 3 votes",
                      "2nd choice · 2 votes",
                      "3rd choice · 1 vote",
                    ][i]
                  }
                  <select
                    required
                    disabled={!open || busy}
                    value={choices[i] || ""}
                    onChange={(e) => {
                      const next = Array.from(
                        { length: required },
                        (_, j) => choices[j] || "",
                      );
                      next[i] = e.target.value;
                      draft(answers, next);
                    }}
                  >
                    <option value="">Choose a pour</option>
                    {round?.gallery
                      .filter((photo) => photo.entryId !== state.entry?.id)
                      .map((photo) => (
                        <option
                          key={photo.entryId}
                          value={photo.entryId}
                          disabled={choices.some(
                            (choice, j) => j !== i && choice === photo.entryId,
                          )}
                        >
                          Pour {photo.number}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
              <button
                className="button primary wide"
                disabled={
                  !open ||
                  busy ||
                  choices.filter(Boolean).length < required ||
                  !required
                }
              >
                {busy ? "Saving…" : "Submit ranked vote"}
              </button>
            </form>
          )}
        </>
      )}
      {!open && (
        <p className="small muted">
          {state.phase === "ready"
            ? "Waiting for the host."
            : "This stage is closed."}
        </p>
      )}
    </PhoneQuestion>
  );
}

export function TieBreakControls({
  state,
  command,
  busy,
}: {
  state: SessionState;
  command: (command: string, extra?: Record<string, unknown>) => Promise<void>;
  busy: boolean;
}) {
  const ties = state.round?.ties || [];
  const [order, setOrder] = useState(ties.map((t) => t.entryId));

  const ids = ties.map((t) => t.entryId).join(":");
  useEffect(() => {
    setOrder(ids.split(":").filter(Boolean));
  }, [ids]);
  if (
    state.round?.kind !== "pour" ||
    !ties.some((t, i) => ties.some((v, j) => i !== j && v.votes === t.votes)) ||
    !["closed", "ready"].includes(state.phase)
  )
    return null;
  return (
    <section className="tie-break">
      <h3>Crowd tie-break</h3>
      <p className="small">
        Ask the room, move tied pours into order, then save.
      </p>
      {order.map((id, i) => {
        const t = ties.find((t) => t.entryId === id);
        return t ? (
          <div key={id}>
            <span>
              {t.name} · {t.votes} votes
            </span>
            <button
              className="icon-button"
              disabled={
                busy ||
                i === 0 ||
                ties.find((t) => t.entryId === order[i - 1])?.votes !== t.votes
              }
              aria-label={`Move ${t.name} up`}
              onClick={() => {
                const next = [...order];
                [next[i], next[i - 1]] = [next[i - 1], next[i]];
                setOrder(next);
              }}
            >
              ↑
            </button>
          </div>
        ) : null;
      })}
      <button
        className="button secondary"
        disabled={busy}
        onClick={() => void command("break_ties", { order })}
      >
        Save crowd order
      </button>
    </section>
  );
}
