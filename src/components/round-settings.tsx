"use client";
import { Plus, Trash2 } from "lucide-react";
import type { Slide } from "@/lib/model";
export function RoundSettings({
  slide,
  patch,
}: {
  slide: Slide;
  patch: (fields: Partial<Slide>) => void;
}) {
  const items = slide.formItems || [];
  return (
    <fieldset className="settings-section">
      <legend>Round parameters</legend>
      {slide.kind === "form" && (
        <>
          {items.map((item, i) => (
            <details key={item.id} open={i === 0}>
              <summary>
                {i + 1}. {item.title}
              </summary>
              <label>
                Question {i + 1}
                <input
                  value={item.title}
                  maxLength={300}
                  onChange={(e) =>
                    patch({
                      formItems: items.map((v, n) =>
                        n === i ? { ...v, title: e.target.value } : v,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Points
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={item.points}
                  onChange={(e) =>
                    patch({
                      formItems: items.map((v, n) =>
                        n === i ? { ...v, points: Number(e.target.value) } : v,
                      ),
                    })
                  }
                />
              </label>
              {item.options.map((option, j) => (
                <div className="option-editor" key={j}>
                  <input
                    type="radio"
                    name={`correct-${item.id}`}
                    aria-label={`Question ${i + 1} correct option ${j + 1}`}
                    checked={item.correct === j}
                    onChange={() =>
                      patch({
                        formItems: items.map((v, n) =>
                          n === i ? { ...v, correct: j } : v,
                        ),
                      })
                    }
                  />
                  <input
                    aria-label={`Question ${i + 1} option ${j + 1}`}
                    maxLength={300}
                    value={option}
                    onChange={(e) =>
                      patch({
                        formItems: items.map((v, n) =>
                          n === i
                            ? {
                                ...v,
                                options: v.options.map((o, k) =>
                                  k === j ? e.target.value : o,
                                ),
                              }
                            : v,
                        ),
                      })
                    }
                  />
                  <button
                    className="icon-button"
                    aria-label={`Remove question ${i + 1} option ${j + 1}`}
                    disabled={item.options.length <= 2}
                    onClick={() =>
                      patch({
                        formItems: items.map((v, n) =>
                          n === i
                            ? {
                                ...v,
                                options: v.options.filter((_, k) => k !== j),
                                correct:
                                  v.correct === j
                                    ? 0
                                    : v.correct > j
                                      ? v.correct - 1
                                      : v.correct,
                              }
                            : v,
                        ),
                      })
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              <button
                className="text-button"
                disabled={item.options.length >= 12}
                onClick={() =>
                  patch({
                    formItems: items.map((v, n) =>
                      n === i
                        ? {
                            ...v,
                            options: [
                              ...v.options,
                              `Option ${v.options.length + 1}`,
                            ],
                          }
                        : v,
                    ),
                  })
                }
              >
                Add option
              </button>
              <button
                className="text-button danger"
                disabled={items.length <= 1}
                onClick={() =>
                  patch({ formItems: items.filter((_, n) => n !== i) })
                }
              >
                Remove question
              </button>
            </details>
          ))}
          <button
            className="text-button"
            disabled={items.length >= 24}
            onClick={() =>
              patch({
                formItems: [
                  ...items,
                  {
                    id: crypto.randomUUID(),
                    title: `Sample ${items.length + 1}`,
                    options: ["Option A", "Option B", "Option C"],
                    correct: 0,
                    points: 1000,
                  },
                ],
              })
            }
          >
            <Plus size={14} />
            Add question
          </button>
        </>
      )}
      {["form", "pour-submit", "pour-vote"].includes(slide.kind) && (
        <label>
          Window (seconds)
          <input
            type="number"
            min={5}
            max={3600}
            value={slide.duration}
            onChange={(e) => patch({ duration: Number(e.target.value) })}
          />
        </label>
      )}
      {slide.kind === "pour-submit" && (
        <div className="settings-grid">
          <label>
            First-place points
            <input
              type="number"
              min={0}
              max={100000}
              value={slide.awardStart ?? 10000}
              onChange={(e) => patch({ awardStart: Number(e.target.value) })}
            />
          </label>
          <label>
            Drop per place
            <input
              type="number"
              min={0}
              max={100000}
              value={slide.awardDrop ?? 1000}
              onChange={(e) => patch({ awardDrop: Number(e.target.value) })}
            />
          </label>
        </div>
      )}
      {slide.kind === "pour-vote" && (
        <p className="small muted">
          Rank up to three other pours. First earns 3 votes, second 2, third 1.
        </p>
      )}
      {["form-reveal", "round-results", "pour-results"].includes(
        slide.kind,
      ) && (
        <p className="small muted">
          The first results reveal adds this round to the combined competition.
        </p>
      )}
    </fieldset>
  );
}
