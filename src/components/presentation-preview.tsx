"use client";
import { eventThemeProps } from "@/lib/event-themes";
import { useEffect, useRef, useState } from "react";
import type {
  Deck,
  SessionState,
  Slide,
  Standing,
  RoundState,
} from "@/lib/model";
import { SpecialParticipant } from "./special-rounds";
import { compactPhoto } from "@/lib/image-upload";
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
  const [roundDrafts, setRoundDrafts] = useState<
    Record<string, Partial<RoundState>>
  >({});
  const previewPhotos = useRef<string[]>([]);
  useEffect(
    () => () =>
      previewPhotos.current.forEach((url) => URL.revokeObjectURL(url)),
    [],
  );
  const slide = deck.slides[index],
    scored = ["question", "map"].includes(slide.kind),
    leaderboard = slide.kind === "leaderboard",
    voting = slide.kind === "preference";
  const special = [
    "form",
    "form-reveal",
    "round-results",
    "pour-submit",
    "pour-vote",
    "pour-results",
  ].includes(slide.kind);
  const specialResults = [
    "form-reveal",
    "round-results",
    "pour-results",
  ].includes(slide.kind);
  const formSlide = deck.slides.find(
    (s) => s.roundId === slide.roundId && s.kind === "form",
  );
  const roundDraft = roundDrafts[slide.roundId || ""] || {};
  const roundData: RoundState = {
    id: slide.roundId || "preview",
    kind: slide.kind.startsWith("pour-") ? "pour" : "form",
    stage:
      phase === "revealed"
        ? "revealed"
        : slide.kind === "pour-vote"
          ? "voting"
          : "submissions",
    submitted: false,
    submittedCount: 0,
    votedCount: 0,
    gallery: examples
      ? [1, 2, 3, 4].map((i) => ({
          entryId: `example-${i}`,
          number: i,
          image: `/avatars/face-0${i}.svg`,
        }))
      : [],
    standings:
      phase === "revealed"
        ? ["Your team", "Bloom Crew", "Coffee Club", "Team Espresso"].map(
            (name, i) => ({
              id: i ? `example-${i}` : "preview-team",
              name,
              rank: i + 1,
              score: slide.kind.startsWith("pour-")
                ? 10000 - i * 1000
                : 2000 - i * 500,
            }),
          )
        : [],
    items: formSlide?.formItems?.map((item) =>
      phase === "revealed"
        ? item
        : {
            id: item.id,
            title: item.title,
            options: item.options,
            points: item.points,
          },
    ),
    ...roundDraft,
  };
  if (roundDraft.myPhoto)
    roundData.gallery = [
      {
        entryId: "preview-team",
        number: roundData.gallery.length + 1,
        image: roundDraft.myPhoto,
      },
      ...roundData.gallery,
    ];
  if (phase === "revealed" && slide.kind.startsWith("pour-"))
    roundData.standings = roundData.gallery.map((photo, i) => ({
      id: photo.entryId,
      name:
        photo.entryId === "preview-team" ? "Your team" : `Team ${photo.number}`,
      rank: i + 1,
      score: Math.max(
        0,
        (deck.slides.find(
          (s) => s.roundId === slide.roundId && s.kind === "pour-submit",
        )?.awardStart ?? 10000) -
          i *
            (deck.slides.find(
              (s) => s.roundId === slide.roundId && s.kind === "pour-submit",
            )?.awardDrop ?? 1000),
      ),
    }));
  const previewState = {
    id: "preview",
    title: deck.title,
    code: "ABC123",
    mode: "team",
    status: "live",
    phase,
    index,
    slide,
    settings: deck.settings,
    round: roundData,
    roundSlides: [],
    slideCount: deck.slides.length,
    serverTime: new Date().toISOString(),
    openedAt: null,
    deadline: null,
    attempt: null,
    registrationOpen: true,
    standings: [],
    answeredCount: 0,
    entryCount: 1,
    myAnswers: [],
    entry: { id: "preview-team", name: "Your team" },
  } satisfies SessionState;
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
        } else if (automatic && phase === "answering" && (scored || special)) {
          setCloseReason("time");
          setPhase("celebrating");
          setPhaseEndsAt(Date.now() + 2000);
        } else if (phase === "celebrating") {
          setPhase(special ? "closed" : "revealing");
          setPhaseEndsAt(special ? null : Date.now() + 3000);
        } else {
          setPhase(phase === "revealing" ? "revealed" : "closed");
          setPhaseEndsAt(null);
        }
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [phase, phaseEndsAt, slide.duration, automatic, scored, special]);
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
              round={roundData}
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
          <div
            className="preview-phone event-themed"
            {...eventThemeProps(deck.settings?.eventTheme)}
          >
            <Brand linked={false} />
            {special ? (
              <SpecialParticipant
                key={`${slide.id}:${replay}`}
                state={previewState}
                refresh={async () => {}}
                onPhoto={async (file) => {
                  const blob = await compactPhoto(file);
                  const url = URL.createObjectURL(blob);
                  previewPhotos.current.push(url);
                  return url;
                }}
                onSave={async (action, payload) => {
                  setRoundDrafts((saved) => ({
                    ...saved,
                    [slide.roundId!]: {
                      ...saved[slide.roundId!],
                      ...(action === "round_vote"
                        ? { ballot: payload.choices as string[] }
                        : {
                            submitted: true,
                            ...(payload.photo
                              ? { myPhoto: payload.photo as string }
                              : { myForm: payload.answers as number[] }),
                          }),
                    },
                  }));
                  setCloseReason("all");
                  setPhase("celebrating");
                  setPhaseEndsAt(Date.now() + 2000);
                }}
              />
            ) : (
              phoneSlides.map((s) => (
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
              ))
            )}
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
        {(scored || leaderboard || voting || special) && (
          <button
            className="button primary"
            disabled={["countdown", "celebrating", "revealing"].includes(phase)}
            onClick={() => {
              if (phase === "revealed") setReplay((n) => n + 1);
              if (special) {
                if (specialResults) {
                  setPhase("revealing");
                  setPhaseEndsAt(Date.now() + 3000);
                } else if (phase === "ready") {
                  setPhase("answering");
                  setPhaseEndsAt(Date.now() + slide.duration * 1000);
                } else {
                  setPhase("celebrating");
                  setPhaseEndsAt(Date.now() + 2000);
                }
              } else if (leaderboard) {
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
                : specialResults
                  ? "Reveal round results"
                  : special
                    ? phase === "ready"
                      ? "Play"
                      : "Close submissions"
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
