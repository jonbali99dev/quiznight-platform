"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown } from "lucide-react";
import {
  publishedKey,
  questionOutcome,
  sampleReview,
  type AnswerOutcome,
} from "@/lib/tasting-review";
import { api } from "@/lib/supabase";
import {
  coffeeColor,
  submissionWarnings,
  type TastingAnswer,
  type TastingState,
  type PublicTastingCoffee,
} from "@/lib/tasting";
import countryOptions from "@/lib/country-options.json";
import { Modal, Notice } from "../ui";
import { TastingStandings } from "./tasting-results";
import { PartnerLogos } from "./partner-logos";
import {
  sampleQuestions,
  questionAnswer,
  fermentationLabels,
  eventQuestions,
  eventResponseId,
  questionBlocks,
  type TastingQuestion,
} from "@/lib/tasting-questions";
import { RatingsProvider, RatingControls, useRatings } from "./tasting-ratings";
import { SampleIdentity } from "./sample-identity";
export function TastingClock({
  deadline,
  serverTime,
  onExpire,
}: {
  deadline: string | null;
  serverTime: string;
  onExpire?: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const callback = useRef(onExpire);
  callback.current = onExpire;
  useEffect(() => {
    if (!deadline) {
      setSeconds(0);
      return;
    }
    const end = Date.parse(deadline),
      offset = Date.parse(serverTime) - Date.now();
    let expired = false;
    const tick = () => {
      const s = Math.max(0, Math.ceil((end - Date.now() - offset) / 1000));
      setSeconds(s);
      if (s === 0 && !expired) {
        expired = true;
        callback.current?.();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline, serverTime]);
  return (
    <strong
      className={`tasting-clock ${seconds < 60 ? "near-end" : ""}`}
      aria-label="Time remaining"
    >
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </strong>
  );
}
function CoffeeCard({
  coffee,
  color,
  used,
  guess,
  onGuess,
}: {
  coffee: PublicTastingCoffee;
  color: string;
  used: boolean;
  guess: string;
  onGuess: (value: string) => void;
}) {
  return (
    <article
      className="coffee-reference-card"
      style={{ borderTopColor: color, background: color }}
    >
      <header>
        <h3>{coffee.roaster || "Coffee"}</h3>
        <input
          aria-label={`Temporary guesses for ${coffee.name}`}
          placeholder="A/B"
          value={guess}
          maxLength={3}
          autoCapitalize="characters"
          onChange={(e) => onGuess(e.target.value.toUpperCase())}
          style={{ background: used ? "#f7b6b1" : "#fff" }}
          title={used ? "Used in your selections" : "Not selected"}
        />
      </header>
      <h4>{coffee.name}</h4>
      <dl>
        <dt>Origin</dt>
        <dd>{coffee.origin || "—"}</dd>
        <dt>Processing</dt>
        <dd>
          {coffee.processingDescription ||
            `${coffee.process} · ${fermentationLabels[coffee.fermentation]}`}
        </dd>
        <dt>Varietal</dt>
        <dd>{coffee.varietal || "—"}</dd>
        <dt>Tasting notes</dt>
        <dd>{coffee.notes || "—"}</dd>
      </dl>
    </article>
  );
}
function CoffeeChoice({
  sample,
  details,
  selected,
  coffees,
  disabled,
  onChange,
  outcome,
}: {
  sample: string;
  outcome?: AnswerOutcome;
  details?: {
    roaster: boolean;
    name: boolean;
    origin: boolean;
    process: boolean;
  };
  selected?: string;
  coffees: PublicTastingCoffee[];
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const coffee = coffees.find((c) => c.id === selected);
  const label = (c: PublicTastingCoffee) => {
    const fields = details || {
      roaster: true,
      name: true,
      origin: true,
      process: true,
    };
    return (
      [
        fields.roaster && c.roaster,
        fields.name && c.name,
        fields.origin &&
          (c.originCode ||
            c.origin?.split(/[ ,]/)[0]?.slice(0, 3).toUpperCase()),
        fields.process && (c.processingDescription || c.process),
      ]
        .filter(Boolean)
        .join(" · ") ||
      `Coffee ${coffees.findIndex((item) => item.id === c.id) + 1}`
    );
  };
  return (
    <>
      <button
        type="button"
        className="coffee-select"
        data-selected={Boolean(coffee)}
        aria-label={`Coffee for sample ${sample}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        style={{
          background:
            !outcome && coffee ? coffeeColor(coffee.id, coffees) : undefined,
        }}
        onClick={() => setOpen(true)}
      >
        <span>
          {coffee ? (
            <>
              <b>{label(coffee)}</b>
            </>
          ) : (
            "Choose a coffee"
          )}
        </span>
        <ChevronDown size={18} />
      </button>
      {open && (
        <Modal
          title={`Coffee for sample ${sample}`}
          onClose={() => setOpen(false)}
        >
          <div className="coffee-choice-list">
            <button
              className="coffee-choice"
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
              }}
            >
              Not sure yet
            </button>
            {coffees.map((c) => (
              <button
                type="button"
                className="coffee-choice"
                aria-pressed={selected === c.id}
                key={c.id}
                style={{ background: coffeeColor(c.id, coffees) }}
                onClick={() => {
                  onChange(c.id);
                  setOpen(false);
                }}
              >
                <span>
                  <b>{label(c)}</b>
                </span>
                {selected === c.id && <Check size={18} />}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
function AnswerFeedback({ outcome }: { outcome: AnswerOutcome }) {
  return (
    <span className="answer-feedback" data-outcome={outcome} role="status">
      {outcome === "correct"
        ? "✓ Correct"
        : outcome === "incorrect"
          ? "✕ Incorrect"
          : "No answer"}
    </span>
  );
}
function RadioAnswers({
  legend,
  values,
  value,
  disabled,
  onChange,
  outcome,
}: {
  legend: string;
  outcome?: AnswerOutcome;
  values: { id: string; label: string }[];
  value?: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useRef(crypto.randomUUID());
  return (
    <fieldset className="tasting-question">
      <legend>{legend}</legend>
      <div>
        {values.map((option) => (
          <label
            key={option.id}
            className={value === option.id ? "chosen" : ""}
            data-outcome={value === option.id ? outcome : undefined}
          >
            <input
              type="radio"
              name={id.current}
              value={option.id}
              checked={value === option.id}
              disabled={disabled}
              onChange={() => onChange(option.id)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
type TastingFormProps = {
  state: TastingState;
  refresh: () => Promise<void>;
  previewSubmit?: (answers: TastingAnswer[]) => Promise<void>;
  storagePrefix?: string;
};
export function TastingForm(props: TastingFormProps) {
  return (
    <RatingsProvider
      state={props.state}
      storagePrefix={props.storagePrefix || "tasting-draft"}
    >
      <TastingAnswers {...props} />
    </RatingsProvider>
  );
}
function TastingAnswers({
  state,
  refresh,
  previewSubmit,
  storagePrefix = "tasting-draft",
}: TastingFormProps) {
  const rating = useRatings();
  const [answers, setAnswers] = useState<TastingAnswer[]>([]),
    [notes, setNotes] = useState<Record<string, string>>({}),
    [scratch, setScratch] = useState<Record<string, string>>({});
  const [bank, setBank] = useState(false),
    [review, setReview] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [expired, setExpired] = useState(false),
    [saved, setSaved] = useState(false),
    [localSubmitted, setLocalSubmitted] = useState(false),
    [storageError, setStorageError] = useState(false);
  const sending = useRef(false),
    bankScrollPosition = useRef(0),
    key = `${storagePrefix}:${state.id}:${state.entry?.id || "preview"}`,
    config = state.config;
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      if (Array.isArray(raw.answers)) setAnswers(raw.answers);
      if (raw.notes && typeof raw.notes === "object") setNotes(raw.notes);
      if (raw.scratch && typeof raw.scratch === "object")
        setScratch(raw.scratch);
    } catch {
      setStorageError(true);
    }
    setSaved(true);
  }, [key]);
  useEffect(() => {
    if (!saved) return;
    try {
      localStorage.setItem(key, JSON.stringify({ answers, notes, scratch }));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [key, saved, answers, notes, scratch]);
  useEffect(() => {
    if (state.entry?.submittedAt) {
      setReview(false);
      setError("");
    }
  }, [state.entry?.submittedAt]);
  const locked = Boolean(state.entry?.submittedAt) || localSubmitted,
    open = state.status === "open" && !expired && !locked;
  const actualAnswers = state.entry?.submittedAt
      ? state.entry.answers
      : answers,
    warnings = submissionWarnings(config, actualAnswers);
  function update(sampleId: string, field: keyof TastingAnswer, value: string) {
    setAnswers((current) => {
      const existing = current.find((a) => a.sampleId === sampleId);
      return existing
        ? current.map((a) =>
            a.sampleId === sampleId ? { ...a, [field]: value } : a,
          )
        : [...current, { sampleId, [field]: value }];
    });
  }
  function renderQuestion(
    q: TastingQuestion,
    sampleId: string,
    threshold?: number,
  ) {
    const answer = actualAnswers.find((a) => a.sampleId === sampleId);
    const options = q.options.map((o) => ({
      ...o,
      label:
        q.kind === "altitude"
          ? `${o.label} ${(threshold ?? config.fields.altitudeThreshold).toLocaleString()} m`
          : o.label,
    }));
    const value = questionAnswer(q, answer) || "";
    const change = (value: string) => {
      if (config.questions)
        setAnswers((current) => {
          const old = current.find((a) => a.sampleId === sampleId);
          const next = {
            ...old,
            sampleId,
            responses: { ...old?.responses, [q.id]: value },
          };
          return old
            ? current.map((a) => (a.sampleId === sampleId ? next : a))
            : [...current, next];
        });
      else
        update(
          sampleId,
          q.kind === "country" || q.kind === "continent"
            ? "origin"
            : (q.kind as keyof TastingAnswer),
          value,
        );
    };
    const revealedKey = publishedKey(state, q, sampleId);
    const outcome = questionOutcome(state, q, sampleId, answer);
    const correct =
      q.input === "text" && q.marking !== "unscored" && revealedKey
        ? { label: revealedKey.split("\n").join(" / ") }
        : options.find((o) => o.id === revealedKey);
    return (
      <div className="tasting-question-field" key={q.id} data-outcome={outcome}>
        {outcome && <AnswerFeedback outcome={outcome} />}
        {q.input === "text" ? (
          <label>
            {q.label}
            {q.marking === "unscored" && <small>Optional · unscored</small>}
            <textarea
              rows={2}
              maxLength={1000}
              value={value}
              disabled={!open || busy}
              onChange={(e) => change(e.target.value)}
            />
          </label>
        ) : q.input === "select" ? (
          <label className="tasting-origin">
            {q.label}
            <select
              value={value}
              disabled={!open || busy}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">Choose an answer</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <RadioAnswers
            legend={q.label}
            outcome={outcome}
            values={options}
            value={value}
            disabled={!open || busy}
            onChange={change}
          />
        )}
        {correct && <p className="sample-reveal">Correct: {correct.label}</p>}
      </div>
    );
  }
  function renderBlocks(afterSample: string) {
    return questionBlocks(config)
      .filter((b) => b.afterSample === afterSample)
      .map((block) => (
        <section
          className="tasting-sample tasting-bonus"
          key={block.id}
          aria-label={block.title}
        >
          <h2>{block.title}</h2>
          <ol className="participant-block-questions">
            {block.questions.map((q) => (
              <li key={q.id}>{renderQuestion(q, eventResponseId)}</li>
            ))}
          </ol>
        </section>
      ));
  }
  async function submit() {
    if (sending.current || !open || !rating.ready) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      // Construct only the scored guesses; notes and scratch marks never leave this device.
      const payload = config.samples.map((s) => {
        const a = answers.find((a) => a.sampleId === s.id);
        return config.mode === "match"
          ? { sampleId: s.id, coffeeId: a?.coffeeId || "" }
          : config.questions
            ? {
                sampleId: s.id,
                responses: Object.fromEntries(
                  sampleQuestions(config, s.id).map((q) => [
                    q.id,
                    questionAnswer(q, a) || "",
                  ]),
                ),
              }
            : {
                sampleId: s.id,
                process: a?.process || "",
                fermentation: a?.fermentation || "",
                origin: a?.origin || "",
                altitude: a?.altitude || "",
              };
      });
      if (eventQuestions(config).length)
        payload.push({
          sampleId: eventResponseId,
          responses: Object.fromEntries(
            eventQuestions(config).map((q) => [
              q.id,
              questionAnswer(
                q,
                answers.find((a) => a.sampleId === eventResponseId),
              ) || "",
            ]),
          ),
        });
      if (previewSubmit) await previewSubmit(payload);
      else
        await api(
          "tasting_submit",
          {
            id: state.id,
            answers: payload,
            ...(config.ratings ? { ratings: rating.ratings } : {}),
          },
          "player",
        );
      setLocalSubmitted(true);
      rating.markSubmitted();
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
  return (
    <div className="tasting-form">
      <div className="tasting-event-heading">
        <div>
          <span className="eyebrow">
            {state.entry?.name || "Preview participant"}
          </span>
          <h1>{state.title}</h1>
        </div>
        {state.status === "open" && (
          <TastingClock
            deadline={state.deadline}
            serverTime={state.serverTime}
            onExpire={() => {
              setExpired(true);
            }}
          />
        )}
      </div>
      {config.instructions && (
        <p className="tasting-instructions">{config.instructions}</p>
      )}
      {error && <Notice>{error}</Notice>}
      {storageError && (
        <Notice>
          This browser couldn’t save your draft. Keep this page open until you
          submit.
        </Notice>
      )}
      {state.status === "draft" && (
        <Notice>
          You’re registered. The organiser will open the tasting shortly.
        </Notice>
      )}
      {locked && (
        <div className="tasting-confirmation" role="status">
          <Check size={22} />
          <div>
            <strong>Submission received</strong>
            <p>
              Your guesses are locked. Your private notes can still be edited.
            </p>
          </div>
        </div>
      )}
      {state.status === "closed" && !locked && (
        <Notice>
          Submissions are closed. Your private notes are still here.
        </Notice>
      )}
      {state.status === "revealed" && (
        <section className="tasting-results">
          <h2>Results</h2>
          <p>
            {state.entry?.score !== undefined
              ? `Your score: ${state.entry.score} points.`
              : ""}{" "}
            Highest score wins; earlier submissions break ties.
          </p>
          <TastingStandings standings={state.standings} />
        </section>
      )}
      {config.mode === "match" && (
        <button
          type="button"
          className="coffee-bank-rail"
          aria-haspopup="dialog"
          aria-expanded={bank}
          onClick={() => setBank(true)}
        >
          <BookOpen size={18} />
          <span>Coffee reference</span>
        </button>
      )}
      <div className="tasting-sample-list">
        {renderBlocks("start")}
        {config.samples.map((sample) => {
          const a = actualAnswers.find((a) => a.sampleId === sample.id),
            reveal = state.reveal?.find((r) => r.sampleId === sample.id),
            review = sampleReview(state, sample.id, a);
          return (
            <Fragment key={sample.id}>
              <section className="tasting-sample" data-review={Boolean(review)}>
                {review && (
                  <p
                    className="sample-review-total"
                    aria-label={`Sample ${sample.label}: ${review.correct} of ${review.total} correct`}
                  >
                    {review.correct} / {review.total} correct
                  </p>
                )}
                <RatingControls id={sample.id} label={sample.label} />
                <h2>
                  <SampleIdentity label={sample.label} config={config} />
                </h2>
                {config.mode === "match" ? (
                  <>
                    <div
                      className="tasting-match-response"
                      data-outcome={
                        review && "outcome" in review
                          ? review.outcome
                          : undefined
                      }
                    >
                      {review && "outcome" in review && (
                        <AnswerFeedback outcome={review.outcome!} />
                      )}
                      <CoffeeChoice
                        sample={sample.label}
                        outcome={
                          review && "outcome" in review
                            ? review.outcome
                            : undefined
                        }
                        details={config.choiceDetails}
                        selected={a?.coffeeId}
                        coffees={config.coffees}
                        disabled={!open || busy}
                        onChange={(id) => update(sample.id, "coffeeId", id)}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    {sampleQuestions(config, sample.id).map((q) =>
                      renderQuestion(q, sample.id, sample.altitudeThreshold),
                    )}
                  </>
                )}
                {config.personalNotes !== false && (
                  <input
                    className="tasting-personal-note"
                    type="text"
                    maxLength={2000}
                    value={notes[sample.id] || ""}
                    placeholder="Personal notes"
                    aria-label={`Personal notes for sample ${sample.label}`}
                    onChange={(e) =>
                      setNotes((n) => ({ ...n, [sample.id]: e.target.value }))
                    }
                  />
                )}
                {reveal && (
                  <div className="sample-reveal">
                    <strong>
                      {reveal.coffee.roaster} · {reveal.coffee.name}
                    </strong>
                    <p>
                      {reveal.coffee.origin} · {reveal.coffee.process} ·{" "}
                      {reveal.coffee.fermentation === "advanced"
                        ? fermentationLabels.advanced
                        : fermentationLabels.traditional}
                    </p>
                    {reveal.coffee.processingDescription && (
                      <p className="tasting-instructions">
                        {reveal.coffee.processingDescription}
                      </p>
                    )}
                    {config.fields.origin !== "none" && (
                      <p>
                        {config.fields.origin === "continent"
                          ? reveal.continent
                          : countryOptions.find((c) => c.id === reveal.country)
                              ?.name}
                      </p>
                    )}
                    {config.fields.altitude && (
                      <p>
                        {reveal.altitude === "higher" ? "At least" : "Below"}{" "}
                        {config.fields.altitudeThreshold.toLocaleString()} m
                      </p>
                    )}
                  </div>
                )}
              </section>
              {renderBlocks(sample.id)}
            </Fragment>
          );
        })}
        {renderBlocks("end")}
      </div>
      {open && (
        <div className="tasting-submit">
          <p className="small muted">
            Draft saved on this device. One final submission; fixed points.
          </p>
          <button
            className="button primary wide"
            disabled={busy || !rating.ready}
            onClick={() => setReview(true)}
          >
            Review & submit
          </button>
        </div>
      )}
      <PartnerLogos logos={config.presentation?.partnerLogos} />
      {bank && (
        <Modal
          title="Coffee reference"
          focusInput={false}
          scrollPosition={bankScrollPosition}
          onClose={() => setBank(false)}
        >
          <div className="coffee-bank">
            <p className="small muted">
              A red scratch box means you’ve selected this coffee. Scratch
              guesses are private and don’t change your answers.
            </p>
            <div>
              {config.coffees.map((coffee) => (
                <CoffeeCard
                  key={coffee.id}
                  coffee={coffee}
                  used={actualAnswers.some((a) => a.coffeeId === coffee.id)}
                  color={coffeeColor(coffee.id, config.coffees)}
                  guess={scratch[coffee.id] || ""}
                  onGuess={(value) =>
                    setScratch((current) => ({
                      ...current,
                      [coffee.id]: value,
                    }))
                  }
                />
              ))}
            </div>
          </div>
        </Modal>
      )}
      {review && (
        <Modal
          title="Submit your guesses?"
          onClose={() => {
            if (!busy) setReview(false);
          }}
        >
          <div className="stack">
            <p>
              Your final submission locks your guesses. Points don’t decrease
              over time; submission time breaks tied scores.
            </p>
            {warnings.missing > 0 && (
              <Notice>
                {warnings.missing} unanswered{" "}
                {warnings.missing === 1 ? "guess" : "guesses"} will receive no
                points.
              </Notice>
            )}
            {warnings.duplicates.length > 0 && (
              <Notice>
                These coffees were selected more than once:{" "}
                {warnings.duplicates.join(", ")}. Repeated choices are allowed.
              </Notice>
            )}
            <div className="tasting-review-actions">
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setReview(false)}
              >
                Keep editing
              </button>
              <button
                className="button primary"
                disabled={busy}
                onClick={() => void submit()}
              >
                {busy ? "Submitting…" : "Submit final answers"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
