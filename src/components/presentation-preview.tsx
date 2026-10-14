"use client";
import { useEffect, useRef, useState } from "react";
import type { Deck } from "@/lib/model";
import { SlideView } from "./slide-view";
import { Modal } from "./ui";
export function PresentationPreview({
  deck,
  initialIndex,
  onClose,
}: {
  deck: Deck;
  initialIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initialIndex),
    [phase, setPhase] = useState("ready"),
    [count, setCount] = useState(3);
  const stage = useRef<HTMLDivElement>(null);
  const slide = deck.slides[index],
    scored = ["question", "map"].includes(slide.kind),
    leaderboard = slide.kind === "leaderboard";
  useEffect(() => {
    setPhase("ready");
    setCount(3);
  }, [index]);
  useEffect(() => {
    if (!["countdown", "revealing"].includes(phase)) return;
    const timer = setTimeout(() => {
      if (count <= 1)
        setPhase(phase === "countdown" ? "answering" : "revealed");
      else setCount(count - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [phase, count]);
  return (
    <Modal title="Presentation preview" onClose={onClose}>
      <div className="preview-stage" ref={stage}>
        <SlideView
          slide={slide}
          settings={deck.settings}
          choicesVisible={
            !scored || ["answering", "revealing", "revealed"].includes(phase)
          }
          revealed={phase === "revealed"}
          resultsVisible={["revealing", "revealed"].includes(phase)}
          results={slide.options.map((_, i) => ({
            option: i,
            total: [8, 5, 3, 6][i % 4],
          }))}
          standings={
            leaderboard && phase === "revealed"
              ? ["Bean Team", "Bloom Crew", "Coffee Club", "Team Espresso"].map(
                  (name, i) => ({
                    id: name,
                    name,
                    rank: i + 1,
                    score: 4200 - i * 450,
                  }),
                )
              : []
          }
          clock={phase === "countdown" ? count : undefined}
          joinUrl={
            typeof window !== "undefined"
              ? `${window.location.origin}/join?code=ABC123`
              : undefined
          }
        />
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
        {(scored || leaderboard) && (
          <button
            className="button primary"
            disabled={
              phase === "countdown" ||
              phase === "revealing" ||
              phase === "revealed"
            }
            onClick={() => {
              if (leaderboard) setPhase("revealed");
              else if (phase === "ready") setPhase("countdown");
              else {
                setCount(3);
                setPhase("revealing");
              }
            }}
          >
            {leaderboard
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
    </Modal>
  );
}
