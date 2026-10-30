"use client";
import { useState } from "react";
import { eventThemeProps } from "@/lib/event-themes";
import {
  publicTastingConfig,
  type TastingConfig,
  type TastingState,
} from "@/lib/tasting";
import { correctAnswer, sampleQuestions } from "@/lib/tasting-questions";
import { presentationPage, presentationSections } from "@/lib/tasting-results";
import { TastingStage } from "./tasting-display";
import { RevealControls } from "./reveal-controls";

export function TastingPresentationPreview({
  config,
  title,
}: {
  config: TastingConfig;
  title: string;
}) {
  const [section, setSection] = useState("join"),
    [page, setPage] = useState(0),
    [step, setStep] = useState(0);
  const publicConfig = publicTastingConfig(config);
  const state: TastingState = {
    id: "preview",
    title,
    code: "PREVIEW",
    mode: config.mode,
    status: "revealed",
    revision: 0,
    serverTime: new Date().toISOString(),
    openedAt: null,
    deadline: null,
    config: publicConfig,
    entryCount: 20,
    submittedCount: 20,
    presentationSection: section,
    presentationPage: page,
    presentationStep: step,
    standings: Array.from({ length: 20 }, (_, i) => ({
      id: `preview-${i}`,
      name: `Participant ${i + 1}`,
      rank: i + 1,
      score: (20 - i) * 100,
      submittedAt: "",
      elapsedMs: (10 + i) * 60000,
    })),
    summary: {
      submitted: 20,
      ratings: config.ratings,
      samples: config.samples.map((sample, i) => {
        const coffee = config.coffees.find((c) => c.id === sample.coffeeId)!;
        const correct = 8 + ((i * 3) % 13);
        const attributes = sampleQuestions(publicConfig, sample.id).map((q) => {
          const answer = correctAnswer(
            q,
            coffee,
            config.fields.altitudeThreshold,
          );
          return {
            label: q.label,
            correct,
            total: 20,
            answer: q.options.find((o) => o.id === answer)?.label || answer,
          };
        });
        return {
          id: sample.id,
          label: sample.label,
          coffee,
          correct,
          total: 20,
          attributes,
          positive: 12 - (i % 12),
          negative: i % 8,
          net: 12 - (i % 12) - (i % 8),
        };
      }),
    },
  };
  const paging = presentationPage(state);
  const sections = [
    ["join", "Join", "showJoin"],
    ["progress", "Progress", "showProgress"],
    ["coffees", "Coffee reveals", "showCoffees"],
    ["favourites", "Favourites", "showFavourites"],
    ["standings", "Standings", "showStandings"],
  ] as const;
  return (
    <div className="tasting-presentation-preview">
      <p className="small muted">
        Sample responses · nothing is submitted or saved.
      </p>
      <nav
        className="presentation-section-controls"
        aria-label="Preview sections"
      >
        {sections
          .filter(([id]) => presentationSections(publicConfig).includes(id))
          .map(([id, label]) => (
            <button
              className="button secondary"
              key={id}
              aria-pressed={section === id}
              onClick={() => {
                setSection(id);
                setPage(0);
                setStep(0);
              }}
            >
              {label}
            </button>
          ))}
      </nav>
      <RevealControls state={state} onStep={setStep} />
      <div
        className="tasting-preview-screen event-themed"
        {...eventThemeProps(config.eventTheme)}
      >
        <TastingStage state={state} />
      </div>
      {paging.pages > 1 && (
        <div className="row">
          <button
            className="button secondary"
            disabled={paging.page === 0}
            onClick={() => {
              setPage(paging.page - 1);
              setStep(0);
            }}
          >
            Previous page
          </button>
          <span>
            Page {paging.page + 1} / {paging.pages}
          </span>
          <button
            className="button secondary"
            disabled={paging.page + 1 === paging.pages}
            onClick={() => {
              setPage(paging.page + 1);
              setStep(0);
            }}
          >
            Next page
          </button>
        </div>
      )}
    </div>
  );
}
