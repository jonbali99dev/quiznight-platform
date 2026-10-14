"use client";
import { useEffect, useRef, useState } from "react";
import type { Deck, SessionState, Slide, Standing } from "@/lib/model";
import { SlideView } from "./slide-view";
import { Brand, Modal } from "./ui";
import { PreviewPhone, type PreviewAnswer } from "./preview-phone";
import { ResultsMarker, ResponseCounter } from "./live-progress";
export function PresentationPreview({
  deck,
  initialIndex,
  onClose,
}: {
  deck: Deck;
  initialIndex: number;
  onClose: () => void;
}) {
  const [closeReason, setCloseReason] = useState<"all" | "time" | "host">(
    "time",
  );
  const [automatic, setAutomatic] = useState(true);
  const [index, setIndex] = useState(initialIndex),
    [phase, setPhase] = useState<SessionState["phase"]>("ready"),
    [count, setCount] = useState(3),
    [replay, setReplay] = useState(0),
    [deviceReducedMotion, setDeviceReducedMotion] = useState(false),
    [phaseEndsAt, setPhaseEndsAt] = useState<number | null>(null),
    [answeringStartedAt, setAnsweringStartedAt] = useState(0),
    [answers, setAnswers] = useState<Record<string, PreviewAnswer>>({}),
    [examples, setExamples] = useState(true),
    [publishedStandings, setPublishedStandings] = useState<Standing[]>([]),
    [shownStandings, setShownStandings] = useState<Standing[]>([]);
  const stage = useRef<HTMLDivElement>(null);
  const slide = deck.slides[index],
    scored = ["question", "map"].includes(slide.kind),
    leaderboard = slide.kind === "leaderboard",
    voting = slide.kind === "preference";
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setDeviceReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const reducedMotion =
    deck.settings?.motion === "reduced" ||
    (deck.settings?.motion !== "animated" && deviceReducedMotion);
  useEffect(() => {
    setPhase(slide.kind === "preference" ? "answering" : "ready");
    setCount(3);
    setPhaseEndsAt(null);
    setAnswers({});
    setShownStandings([]);
  }, [index, slide.id, slide.kind]);
  useEffect(() => {
    if (!phaseEndsAt) return;
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((phaseEndsAt - Date.now()) / 1000),
      );
      setCount(remaining);
      if (remaining === 0) {
        if (phase === "countdown") {
          const started = Date.now();
          setAnsweringStartedAt(started);
          setPhase("answering");
          setPhaseEndsAt(started + slide.duration * 1000);
        } else if (automatic && phase === "answering" && scored) {
          setCloseReason("time");
          setPhase("celebrating");
          setPhaseEndsAt(Date.now() + 2000);
        } else if (phase === "celebrating") {
          setPhase("revealing");
          setPhaseEndsAt(Date.now() + 3000);
        } else {
          setPhase(phase === "revealing" ? "revealed" : "closed");
          setPhaseEndsAt(null);
        }
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [phase, phaseEndsAt, slide.duration, automatic, scored]);
  function submit(answerSlide: Slide, answer: number | number[]) {
    if (phase !== "answering") return;
    setAnswers((saved) =>
      saved[answerSlide.id]
        ? saved
        : {
            ...saved,
            [answerSlide.id]: {
              answer,
              elapsedMs: Math.max(0, Date.now() - answeringStartedAt),
            },
          },
    );
  }
  const results = slide.options.map((_, i) => ({
    option: i,
    total:
      (examples ? [8, 5, 3, 6][i % 4] : 0) +
      (Array.isArray(answers[slide.id]?.answer)
        ? (answers[slide.id].answer as number[])[i]
        : answers[slide.id]?.answer === i
          ? 1
          : 0),
  }));
  const phoneSlides = [slide];
  if (scored && slide.delivery === "round") {
    for (let i = index + 1; i < deck.slides.length; i++) {
      const next = deck.slides[i];
      if (
        !["question", "map"].includes(next.kind) ||
        next.segment !== slide.segment
      )
        break;
      phoneSlides.push(next);
    }
  }
  const completedPreview = phoneSlides.every((s) => Boolean(answers[s.id]));
  useEffect(() => {
    if (automatic && scored && phase === "answering" && completedPreview) {
      setCloseReason("all");
      setPhase("celebrating");
      setPhaseEndsAt(Date.now() + 2000);
    }
  }, [automatic, scored, phase, completedPreview]);
  return (
    <Modal title="Presentation preview" onClose={onClose}>
      <label className="checkbox preview-examples">
        <input
          type="checkbox"
          checked={automatic}
          onChange={(e) => setAutomatic(e.target.checked)}
        />
        Automatic close and reveal
      </label>
      <label className="checkbox preview-examples">
        <input
          type="checkbox"
          checked={examples}
          onChange={(e) => setExamples(e.target.checked)}
        />
        Example responses
      </label>
      <div className="preview-layout">
        <section className="preview-venue">
          <h3>Venue screen</h3>
          <div className="preview-stage" ref={stage}>
            <ResultsMarker
              state={{ phase, closeReason, slide, settings: deck.settings }}
            />
            <SlideView
              key={`${slide.id}:${replay}`}
              slide={slide}
              settings={deck.settings}
              choicesVisible={
                !scored ||
                ["answering", "closed", "revealing", "revealed"].includes(phase)
              }
              revealed={phase === "revealed"}
              resultsVisible={["revealing", "revealed"].includes(phase)}
              results={results}
              responseCounter={
                scored && phase === "answering" ? (
                  <ResponseCounter
                    state={{
                      answeredCount: completedPreview ? 1 : 0,
                      entryCount: 1,
                      mode: "team",
                      settings: deck.settings,
                    }}
                  />
                ) : undefined
              }
              standings={
                leaderboard && phase === "revealed" ? shownStandings : []
              }
              clock={
                ["countdown", "answering"].includes(phase) && !voting
                  ? count
                  : undefined
              }
              joinUrl={
                typeof window !== "undefined"
                  ? `${window.location.origin}/join?code=ABC123`
                  : undefined
              }
            />
          </div>
        </section>
        <section className="preview-participant">
          <h3>Phone screen</h3>
          <div className="preview-phone">
            <Brand />
            {phoneSlides.map((s) => (
              <PreviewPhone
                key={`${s.id}:${replay}`}
                slide={s}
                phase={phase}
                count={count}
                answer={answers[s.id]}
                onSubmit={(answer) => submit(s, answer)}
                standings={shownStandings}
                fixedScoring={scored && slide.delivery === "round"}
              />
            ))}
          </div>
        </section>
      </div>
      <div className="preview-controls">
        <button
          className="button secondary"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          Previous
        </button>
        <span>
          {index + 1} / {deck.slides.length}
        </span>
        {(scored || leaderboard || voting) && (
          <button
            className="button primary"
            disabled={["countdown", "celebrating", "revealing"].includes(phase)}
            onClick={() => {
              if (phase === "revealed") setReplay((n) => n + 1);
              if (leaderboard) {
                if (phase !== "revealed") {
                  const standings = [
                    "Bean Team",
                    "Bloom Crew",
                    "Coffee Club",
                    "Team Espresso",
                  ]
                    .map((name, i) => {
                      const previous = publishedStandings.find(
                        (team) => team.id === name,
                      );
                      return {
                        id: name,
                        name,
                        rank: i + 1,
                        score: previous
                          ? previous.score + (i + 1) * 600
                          : 4200 - i * 450,
                        previousScore: previous?.score || 0,
                        previousRank: previous?.rank,
                        colorIndex: previous?.colorIndex ?? i,
                      };
                    })
                    .sort((a, b) => b.score - a.score)
                    .map((team, i) => ({ ...team, rank: i + 1 }));
                  setShownStandings(standings);
                  setPublishedStandings(standings);
                }
                setPhase("revealed");
                setPhaseEndsAt(null);
              } else if (voting)
                setPhase((current) =>
                  current === "answering" ? "closed" : "answering",
                );
              else if (phase === "ready") {
                setPhase("countdown");
                setCount(3);
                setPhaseEndsAt(Date.now() + 3000);
              } else {
                setCount(3);
                setCloseReason("host");
                setPhase(automatic ? "celebrating" : "revealing");
                setPhaseEndsAt(Date.now() + (automatic ? 2000 : 3000));
              }
            }}
          >
            {phase === "revealed"
              ? "Replay reveal"
              : voting
                ? phase === "answering"
                  ? "Close voting"
                  : "Open voting"
                : leaderboard
                  ? "Reveal standings"
                  : phase === "revealing"
                    ? "Revealing…"
                    : phase === "ready"
                      ? "Play"
                      : phase === "countdown"
                        ? count
                        : "Reveal"}
          </button>
        )}
        <button
          className="button secondary"
          disabled={index === deck.slides.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          Next
        </button>
        <button
          className="button secondary"
          onClick={() => void stage.current?.requestFullscreen()}
        >
          Full screen
        </button>
      </div>
      {(scored || leaderboard) && (
        <p className="small muted">Preview uses example votes and scores.</p>
      )}
      {reducedMotion && (
        <p className="small muted" role="status">
          Animations are reduced. Change this in Deck style.
        </p>
      )}
    </Modal>
  );
}
