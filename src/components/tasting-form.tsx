"use client";
import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, ChevronDown } from "lucide-react";
import { api } from "@/lib/supabase";
import {
  coffeeColor,
  continents,
  processes,
  fermentations,
  submissionWarnings,
  type TastingAnswer,
  type TastingState,
  type PublicTastingCoffee,
} from "@/lib/tasting";
import countryOptions from "@/lib/country-options.json";
import { Modal, Notice } from "./ui";
import { PhoneStandings } from "./phone-question";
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
  guess,
  onGuess,
}: {
  coffee: PublicTastingCoffee;
  color: string;
  guess: string;
  onGuess: (value: string) => void;
}) {
  return (
    <article
      className="coffee-reference-card"
      style={{ borderTopColor: color }}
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
          style={{ background: color }}
        />
      </header>
      <h4>{coffee.name}</h4>
      <dl>
        <dt>Origin</dt>
        <dd>{coffee.origin || "—"}</dd>
        <dt>Processing</dt>
        <dd>
          {coffee.process} ·{" "}
          {coffee.fermentation === "advanced"
            ? "advanced fermentation"
            : "traditional fermentation"}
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
  selected,
  coffees,
  disabled,
  onChange,
}: {
  sample: string;
  selected?: string;
  coffees: PublicTastingCoffee[];
  disabled: boolean;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const coffee = coffees.find((c) => c.id === selected);
  return (
    <>
      <button
        type="button"
        className="coffee-select"
        aria-label={`Coffee for sample ${sample}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        style={{
          background: coffee ? coffeeColor(coffee.id, coffees) : undefined,
        }}
        onClick={() => setOpen(true)}
      >
        <span>
          {coffee ? (
            <>
              <b>
                {coffee.roaster ? `${coffee.roaster} · ` : ""}
                {coffee.name}
              </b>
              <small>{coffee.origin}</small>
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
                  <b>
                    {c.roaster ? `${c.roaster} · ` : ""}
                    {c.name}
                  </b>
                  <small>{c.origin}</small>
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
function RadioAnswers({
  legend,
  values,
  value,
  disabled,
  onChange,
}: {
  legend: string;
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
export function TastingForm({
  state,
  refresh,
  previewSubmit,
  storagePrefix = "tasting-draft",
}: {
  state: TastingState;
  refresh: () => Promise<void>;
  previewSubmit?: (answers: TastingAnswer[]) => Promise<void>;
  storagePrefix?: string;
}) {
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
  async function submit() {
    if (sending.current || !open) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      // Construct only the scored guesses; notes and scratch marks never leave this device.
      const payload = config.samples.map((s) => {
        const a = answers.find((a) => a.sampleId === s.id);
        return config.mode === "match"
          ? { sampleId: s.id, coffeeId: a?.coffeeId || "" }
          : {
              sampleId: s.id,
              process: a?.process || "",
              fermentation: a?.fermentation || "",
              origin: a?.origin || "",
              altitude: a?.altitude || "",
            };
      });
      if (previewSubmit) await previewSubmit(payload);
      else
        await api(
          "tasting_submit",
          { id: state.id, answers: payload },
          "player",
        );
      setLocalSubmitted(true);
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
              void refresh();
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
          <PhoneStandings standings={state.standings} />
        </section>
      )}
      {config.mode === "match" && (
        <button
          type="button"
          className="coffee-bank-toggle button secondary"
          aria-haspopup="dialog"
          aria-expanded={bank}
          onClick={() => setBank(true)}
        >
          <BookOpen size={18} />
          Coffee reference
        </button>
      )}
      <div className="tasting-sample-list">
        {config.samples.map((sample) => {
          const a = actualAnswers.find((a) => a.sampleId === sample.id),
            reveal = state.reveal?.find((r) => r.sampleId === sample.id);
          return (
            <section className="tasting-sample" key={sample.id}>
              <h2>
                <span aria-hidden="true">{sample.label}</span>Sample{" "}
                {sample.label}
              </h2>
              {config.mode === "match" ? (
                <>
                  <CoffeeChoice
                    sample={sample.label}
                    selected={a?.coffeeId}
                    coffees={config.coffees}
                    disabled={!open || busy}
                    onChange={(id) => update(sample.id, "coffeeId", id)}
                  />
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={notes[sample.id] || ""}
                    placeholder="Personal notes"
                    aria-label={`Personal notes for sample ${sample.label}`}
                    onChange={(e) =>
                      setNotes((n) => ({ ...n, [sample.id]: e.target.value }))
                    }
                  />
                </>
              ) : (
                <>
                  {config.fields.process && (
                    <RadioAnswers
                      legend="Processing"
                      values={processes.map((id) => ({
                        id,
                        label: id[0].toUpperCase() + id.slice(1),
                      }))}
                      value={a?.process}
                      disabled={!open || busy}
                      onChange={(value) => update(sample.id, "process", value)}
                    />
                  )}
                  {config.fields.fermentation && (
                    <RadioAnswers
                      legend="Fermentation"
                      values={fermentations.map((id) => ({
                        id,
                        label:
                          id === "advanced"
                            ? "Extended / advanced"
                            : "Traditional",
                      }))}
                      value={a?.fermentation}
                      disabled={!open || busy}
                      onChange={(value) =>
                        update(sample.id, "fermentation", value)
                      }
                    />
                  )}
                  {config.fields.origin !== "none" && (
                    <label className="tasting-origin">
                      {config.fields.origin === "country"
                        ? "Origin country"
                        : "Origin continent"}
                      <select
                        value={a?.origin || ""}
                        disabled={!open || busy}
                        onChange={(e) =>
                          update(sample.id, "origin", e.target.value)
                        }
                      >
                        <option value="">Choose an origin</option>
                        {(config.fields.origin === "country"
                          ? countryOptions
                          : continents.map((name) => ({ id: name, name }))
                        ).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {config.fields.altitude && (
                    <RadioAnswers
                      legend="Altitude"
                      values={[
                        {
                          id: "higher",
                          label: `At least ${config.fields.altitudeThreshold.toLocaleString()} m`,
                        },
                        {
                          id: "lower",
                          label: `Below ${config.fields.altitudeThreshold.toLocaleString()} m`,
                        },
                      ]}
                      value={a?.altitude}
                      disabled={!open || busy}
                      onChange={(value) => update(sample.id, "altitude", value)}
                    />
                  )}
                </>
              )}
              {reveal && (
                <div className="sample-reveal">
                  <strong>
                    {reveal.coffee.roaster} · {reveal.coffee.name}
                  </strong>
                  <p>
                    {reveal.coffee.origin} · {reveal.coffee.process} ·{" "}
                    {reveal.coffee.fermentation === "advanced"
                      ? "Extended / advanced fermentation"
                      : "Traditional fermentation"}
                  </p>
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
          );
        })}
      </div>
      {open && (
        <div className="tasting-submit">
          <p className="small muted">
            Draft saved on this device. One final submission; fixed points.
          </p>
          <button
            className="button primary wide"
            disabled={busy}
            onClick={() => setReview(true)}
          >
            Review & submit
          </button>
        </div>
      )}
      {bank && (
        <Modal title="Coffee reference" onClose={() => setBank(false)}>
          <div className="coffee-bank">
            <p className="small muted">
              Scratch guesses are private. They don’t change your answers.
            </p>
            <div>
              {config.coffees.map((coffee) => (
                <CoffeeCard
                  key={coffee.id}
                  coffee={coffee}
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
