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
    scored = ["question", "map"].includes(slide.kind);
  useEffect(() => {
    setPhase("ready");
    setCount(3);
  }, [index]);
  useEffect(() => {
    if (phase !== "countdown") return;
    const timer = setTimeout(() => {
      if (count <= 1) setPhase("answering");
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
          choicesVisible={!scored || ["answering", "revealed"].includes(phase)}
          revealed={phase === "revealed"}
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
        {scored && (
          <button
            className="button primary"
            disabled={phase === "countdown" || phase === "revealed"}
            onClick={() => {
              if (phase === "ready") setPhase("countdown");
              else setPhase("revealed");
            }}
          >
            {phase === "ready"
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
    </Modal>
  );
}
