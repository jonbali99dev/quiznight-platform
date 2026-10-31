"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { Coffee, TastingConfig } from "@/lib/tasting";
import { correctAnswer, type TastingQuestion } from "@/lib/tasting-questions";

export function QuestionAnswerKey({
  config,
  question,
  onChange,
  onQuestion,
  onEventKey,
}: {
  config: TastingConfig;
  question: TastingQuestion;
  onChange: (id: string, value: Partial<Coffee>) => void;
  onQuestion: (value: Partial<TastingQuestion>) => void;
  onEventKey: (value: string) => void;
}) {
  const applicable = config.coffees.filter((c) =>
    config.samples.some(
      (s) =>
        s.coffeeId === c.id &&
        (!question.sampleIds || question.sampleIds.includes(s.id)),
    ),
  );
  const [selectedCoffee, setSelectedCoffee] = useState("");
  const coffee =
    applicable.find((c) => c.id === selectedCoffee) || applicable[0];
  const global = question.scope === "event";
  const value = global
    ? config.eventAnswerKeys?.[question.id]
    : coffee
      ? correctAnswer(question, coffee, config.fields.altitudeThreshold)
      : "";
  function choose(answer: string) {
    if (global) return onEventKey(answer);
    if (!coffee) return;
    if (question.kind === "custom")
      onChange(coffee.id, {
        answers: { ...coffee.answers, [question.id]: answer },
      });
    else if (question.kind === "decaf")
      onChange(coffee.id, { decaf: answer === "yes" });
    else if (question.kind !== "altitude")
      onChange(coffee.id, { [question.kind]: answer });
  }
  if (question.input === "text")
    return question.marking === "unscored" ? (
      <p className="small muted">
        Optional written response. No points awarded.
      </p>
    ) : (
      <label>
        Accepted answers
        <textarea
          rows={4}
          maxLength={2000}
          value={value || ""}
          onChange={(e) => choose(e.target.value)}
          placeholder="One accepted answer per line"
        />
        <small>
          Matches ignore capitalisation and extra spaces. Answers stay hidden
          until reveal.
        </small>
      </label>
    );
  return (
    <fieldset className="question-answer-key">
      <legend>Choices & correct answer</legend>
      {!global && (
        <label>
          Answer key for
          <select
            value={coffee?.id || ""}
            onChange={(e) => setSelectedCoffee(e.target.value)}
          >
            {!applicable.length && (
              <option value="">No samples selected</option>
            )}
            {applicable.map((c) => (
              <option value={c.id} key={c.id}>
                Sample{" "}
                {config.samples
                  .filter(
                    (s) =>
                      s.coffeeId === c.id &&
                      (!question.sampleIds ||
                        question.sampleIds.includes(s.id)),
                  )
                  .map((s) => s.label)
                  .join(", ")}{" "}
                · {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="small muted">
        Tick one correct answer. The key stays private until results are
        revealed. Option points replace the question default only when that
        option is correct. Leave blank to use {question.points} points.
        Incorrect answers earn zero.
      </p>
      {question.kind === "altitude" && coffee && (
        <div className="attribute-row">
          <label>
            Actual altitude (m)
            <input
              type="number"
              min={0}
              max={6000}
              value={coffee.altitude}
              onChange={(e) =>
                onChange(coffee.id, { altitude: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Above / below threshold (m)
            <input
              type="number"
              min={0}
              max={6000}
              value={
                coffee.altitudeThreshold ?? config.fields.altitudeThreshold
              }
              onChange={(e) =>
                onChange(coffee.id, {
                  altitudeThreshold: Number(e.target.value),
                })
              }
            />
          </label>
          <p className="small muted">
            The correct choice follows the altitude and threshold.
          </p>
        </div>
      )}
      {question.options.map((option, i) => (
        <div className="question-choice-row" key={option.id}>
          {question.kind === "country" ? (
            <span>{option.label}</span>
          ) : (
            <label>
              Choice {i + 1}
              <input
                maxLength={120}
                value={option.label}
                onChange={(e) =>
                  onQuestion({
                    options: question.options.map((o) =>
                      o.id === option.id ? { ...o, label: e.target.value } : o,
                    ),
                  })
                }
              />
            </label>
          )}
          <label>
            Points if correct
            <input
              aria-label={`Points when ${option.label} is correct`}
              type="number"
              min={0}
              max={1000}
              disabled={!question.enabled}
              placeholder={`Default (${question.points})`}
              value={option.points ?? ""}
              onChange={(e) =>
                onQuestion({
                  options: question.options.map((o) =>
                    o.id === option.id
                      ? {
                          ...o,
                          points:
                            e.target.value === ""
                              ? undefined
                              : Number(e.target.value),
                        }
                      : o,
                  ),
                })
              }
            />
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              aria-label={`Correct answer: ${option.label}`}
              checked={value === option.id}
              disabled={(!global && !coffee) || question.kind === "altitude"}
              onChange={() => choose(option.id)}
            />
            Correct
          </label>
          {question.kind === "custom" && question.options.length > 2 && (
            <button
              type="button"
              className="icon-button"
              aria-label={`Remove choice ${i + 1}`}
              onClick={() =>
                onQuestion({
                  options: question.options.filter((o) => o.id !== option.id),
                })
              }
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      ))}
      {question.kind === "custom" && (
        <button
          type="button"
          className="button secondary"
          disabled={question.options.length >= 12}
          onClick={() =>
            onQuestion({
              options: [
                ...question.options,
                {
                  id: crypto.randomUUID(),
                  label: `Option ${question.options.length + 1}`,
                },
              ],
            })
          }
        >
          Add choice
        </button>
      )}
    </fieldset>
  );
}
