"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import {
  scoreAnswer,
  type Slide,
  type Standing,
  type SessionState,
} from "@/lib/model";
import {
  PhoneQuestion,
  PhoneWaiting,
  PhoneOutcome,
  PhoneStandings,
} from "./phone-question";

export type PreviewAnswer = { answer: number | number[]; elapsedMs: number };

export function PreviewPhone({
  slide,
  phase,
  count,
  answer,
  onSubmit,
  standings,
  fixedScoring = false,
}: {
  slide: Slide;
  phase: SessionState["phase"];
  count: number;
  answer?: PreviewAnswer;
  onSubmit: (answer: number | number[]) => void;
  standings: Standing[];
  fixedScoring?: boolean;
}) {
  const [allocation, setAllocation] = useState(slide.options.map(() => 0));
  const scored = ["question", "map"].includes(slide.kind);
  const voting = slide.kind === "preference";
  const open = phase === "answering" && !answer;
  const choicesVisible = [
    "answering",
    "closed",
    "revealing",
    "revealed",
  ].includes(phase);
  const allocationMode = voting && slide.preferenceMode === "allocation";
  if (scored && phase === "revealed") {
    const points = answer
      ? scoreAnswer(
          answer.elapsedMs,
          slide.duration,
          slide.correct.includes(answer.answer as number),
          fixedScoring || slide.delivery === "round" ? "fixed" : slide.scoring,
        )
      : undefined;
    return <PhoneOutcome slide={slide} points={points} />;
  }
  if (scored && answer) return <PhoneWaiting />;
  return (
    <PhoneQuestion
      slide={
        !choicesVisible && scored
          ? { ...slide, options: [], mapCountries: [] }
          : slide
      }
      mediaRole="host"
      mapDisabled={!open}
      onMapChoose={open ? onSubmit : undefined}
    >
      {slide.kind === "leaderboard" &&
        (phase === "revealed" ? (
          <PhoneStandings standings={standings} />
        ) : (
          <p>Waiting for standings.</p>
        ))}
      {(scored || voting) && (
        <>
          {phase === "countdown" && <p>Get ready… {count}</p>}
          {phase === "ready" && <p>Waiting for the host.</p>}
          {choicesVisible && (
            <div className="phone-options">
              {slide.options.map((option, i) =>
                allocationMode ? (
                  <label key={i} className="allocation-option">
                    <span>{option}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={`Points for ${option}`}
                      value={
                        Array.isArray(answer?.answer)
                          ? answer.answer[i]
                          : allocation[i]
                      }
                      disabled={!open}
                      onChange={(e) =>
                        setAllocation((values) =>
                          values.map((value, n) =>
                            n === i ? Number(e.target.value) : value,
                          ),
                        )
                      }
                    />
                  </label>
                ) : (
                  <button
                    key={i}
                    disabled={!open}
                    className={answer?.answer === i ? "selected" : ""}
                    onClick={() => onSubmit(i)}
                  >
                    <b>{String.fromCharCode(65 + i)}</b>
                    <span>{option}</span>
                    {answer?.answer === i && <Check size={20} />}
                  </button>
                ),
              )}
            </div>
          )}
          {allocationMode && choicesVisible && (
            <>
              <p className="allocation-total">
                {allocation.reduce((sum, value) => sum + value, 0)} / 100 points
                allocated
              </p>
              <button
                className="button primary wide"
                disabled={
                  !open ||
                  allocation.reduce((sum, value) => sum + value, 0) !== 100 ||
                  allocation.some(
                    (value) =>
                      !Number.isInteger(value) || value < 0 || value > 100,
                  )
                }
                onClick={() => onSubmit(allocation)}
              >
                Lock in your answer
              </button>
            </>
          )}
          {voting && answer && <p>Vote received.</p>}
          {phase === "closed" && !answer && <p>Answering is closed.</p>}
        </>
      )}
    </PhoneQuestion>
  );
}
