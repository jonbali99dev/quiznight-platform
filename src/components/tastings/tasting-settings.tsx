"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  coffeeColor,
  coffeeLabel,
  newCoffee,
  type Coffee,
  type TastingConfig,
} from "@/lib/tasting";
import {
  coffeeCountries,
  fermentationLabels,
  questionSet,
  type TastingQuestion,
} from "@/lib/tasting-questions";
import { Modal } from "../ui";
import { EventThemePicker } from "../event-theme-picker";
import { QuestionAnswerKey } from "./question-answer-key";
export function TastingSettings({
  config,
  title,
  onTitle,
  onChange,
}: {
  config: TastingConfig;
  title: string;
  onTitle: (v: string) => void;
  onChange: (v: TastingConfig) => void;
}) {
  const questions = questionSet(config),
    [editing, setEditing] = useState<string | null>(null),
    q = questions.find((q) => q.id === editing);
  const patch = (p: Partial<TastingConfig>) => {
    const next = { ...config, questions, ...p };
    if (next.eventAnswerKeys)
      next.eventAnswerKeys = Object.fromEntries(
        Object.entries(next.eventAnswerKeys).filter(([id]) =>
          next.questions.some((q) => q.id === id && q.scope === "event"),
        ),
      );
    onChange(next);
  };
  const changeQuestion = (id: string, p: Partial<TastingQuestion>) =>
    patch({
      questions: questions.map((q) => (q.id === id ? { ...q, ...p } : q)),
    });
  const changeCoffee = (id: string, p: Partial<Coffee>) =>
    patch({
      coffees: config.coffees.map((c) => (c.id === id ? { ...c, ...p } : c)),
    });
  const details = config.choiceDetails || {
    roaster: true,
    name: true,
    origin: true,
    process: true,
  };
  const presentation = config.presentation || {
    intro: "",
    showJoin: true,
    showProgress: true,
    showCoffees: true,
    showFavourites: true,
    showStandings: true,
  };
  return (
    <div className="tasting-setup-grid">
      <div className="tasting-setup-main">
        <section className="tasting-panel">
          <h2>Event</h2>
          <EventThemePicker
            value={config.eventTheme}
            onChange={(eventTheme) => patch({ eventTheme })}
          />
          <label>
            Event name
            <input
              maxLength={160}
              value={title}
              onChange={(e) => onTitle(e.target.value)}
            />
          </label>
          <div className="tasting-template-options">
            {(["identify", "match"] as const).map((mode) => (
              <button
                key={mode}
                className={config.mode === mode ? "selected" : ""}
                aria-pressed={config.mode === mode}
                onClick={() => patch({ mode })}
              >
                <b>
                  {mode === "identify"
                    ? "Identify processing"
                    : "Match the coffees"}
                </b>
                <span>
                  {mode === "identify"
                    ? "Guess the attributes of each sample."
                    : "Match blind samples to a coffee list."}
                </span>
              </button>
            ))}
          </div>
          <div className="attribute-row">
            <label>
              Duration (minutes)
              <input
                type="number"
                min={5}
                max={180}
                value={config.durationMinutes}
                onChange={(e) =>
                  patch({ durationMinutes: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Sample labels
              <select
                value={config.labelStyle}
                onChange={(e) => {
                  const style = e.target.value as "letters" | "numbers";
                  patch({
                    labelStyle: style,
                    samples: config.samples.map((s, i) => ({
                      ...s,
                      label: coffeeLabel(i, style),
                    })),
                  });
                }}
              >
                <option value="letters">Letters</option>
                <option value="numbers">Numbers</option>
              </select>
            </label>
          </div>
          <label>
            Participant instructions
            <textarea
              rows={2}
              maxLength={3000}
              value={config.instructions}
              onChange={(e) => patch({ instructions: e.target.value })}
            />
          </label>
        </section>
        <section className="tasting-panel">
          <h2>Questions & points</h2>
          <p className="small muted">
            Fixed points. Earliest final submission breaks tied scores.
          </p>
          {config.mode === "identify" ? (
            <>
              <div className="question-rows">
                {questions.map((q, index) => (
                  <div className="question-setting-row" key={q.id}>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        checked={q.enabled}
                        onChange={(e) =>
                          changeQuestion(q.id, { enabled: e.target.checked })
                        }
                      />
                      {q.label}
                    </label>
                    <label className="points-field">
                      <span className="sr-only">{q.label} points</span>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={q.points}
                        onChange={(e) =>
                          changeQuestion(q.id, {
                            points: Number(e.target.value),
                          })
                        }
                      />
                      <small>pts</small>
                    </label>
                    <button
                      className="button secondary"
                      onClick={() => setEditing(q.id)}
                    >
                      Options & answers
                    </button>
                    {[-1, 1].map((direction) => (
                      <button
                        type="button"
                        className="icon-button"
                        key={direction}
                        aria-label={`Move question ${q.label} ${direction < 0 ? "earlier" : "later"}`}
                        disabled={
                          index + direction < 0 ||
                          index + direction >= questions.length
                        }
                        onClick={() => {
                          const reordered = [...questions];
                          [reordered[index], reordered[index + direction]] = [
                            reordered[index + direction],
                            reordered[index],
                          ];
                          patch({ questions: reordered });
                        }}
                      >
                        {direction < 0 ? (
                          <ArrowUp size={14} />
                        ) : (
                          <ArrowDown size={14} />
                        )}
                      </button>
                    ))}
                    {q.kind === "custom" && (
                      <button
                        className="icon-button"
                        aria-label={`Remove ${q.label}`}
                        onClick={() =>
                          patch({
                            questions: questions.filter(
                              (item) => item.id !== q.id,
                            ),
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                className="button secondary"
                disabled={questions.length >= 20}
                onClick={() => {
                  const item: TastingQuestion = {
                    id: crypto.randomUUID(),
                    kind: "custom",
                    label: "Custom question",
                    enabled: true,
                    input: "buttons",
                    points: 1,
                    options: [
                      { id: "choice-1", label: "Option 1" },
                      { id: "choice-2", label: "Option 2" },
                    ],
                  };
                  patch({ questions: [...questions, item] });
                  setEditing(item.id);
                }}
              >
                <Plus size={16} />
                Add multiple-choice question
              </button>
            </>
          ) : (
            <label className="attribute-row">
              Points per correct match
              <input
                type="number"
                min={0}
                max={1000}
                value={config.points.match}
                onChange={(e) =>
                  patch({
                    points: { ...config.points, match: Number(e.target.value) },
                  })
                }
              />
            </label>
          )}
          <label className="inline-check">
            <input
              type="checkbox"
              checked={config.ratings || false}
              onChange={(e) => patch({ ratings: e.target.checked })}
            />
            Coffee upvotes / downvotes
          </label>
          {config.ratings && (
            <p className="small muted">
              6 positive and 6 negative points per participant. Each sample: −3
              to +3. Ratings don’t change quiz scores.
            </p>
          )}
        </section>
        {config.mode === "match" && (
          <section className="tasting-panel">
            <h2>Dropdown details</h2>
            <div className="attribute-row">
              {Object.entries(details).map(([key, value]) => (
                <label className="inline-check" key={key}>
                  <input
                    type="checkbox"
                    checked={value}
                    onChange={(e) =>
                      patch({
                        choiceDetails: { ...details, [key]: e.target.checked },
                      })
                    }
                  />
                  {key === "origin"
                    ? "Origin abbreviation"
                    : key[0].toUpperCase() + key.slice(1)}
                </label>
              ))}
            </div>
          </section>
        )}
        <section className="tasting-panel">
          <h2>Coffees</h2>
          <p className="small muted">
            Colours follow each coffee through selections and results. Correct
            matches stay private until reveal.
          </p>
          {config.coffees.map((c, i) => (
            <details
              key={c.id}
              className="tasting-coffee-editor"
              open={i === 0}
              style={{
                borderLeft: `5px solid ${coffeeColor(c.id, config.coffees)}`,
              }}
            >
              <summary>
                {i + 1}. {c.roaster ? `${c.roaster} · ` : ""}
                {c.name}
              </summary>
              <div className="coffee-edit-rows">
                {(
                  [
                    ["name", "Coffee name", 160],
                    ["roaster", "Roaster", 120],
                    ["origin", "Origin details", 240],
                    ["originCode", "Origin abbreviation", 12],
                    ["varietal", "Varietal", 240],
                  ] as const
                ).map(([key, label, max]) => (
                  <label className="attribute-row" key={key}>
                    {label}
                    <input
                      maxLength={max}
                      value={c[key] || ""}
                      onChange={(e) =>
                        changeCoffee(c.id, { [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
                <label className="attribute-row">
                  Coffee colour
                  <input
                    type="color"
                    value={coffeeColor(c.id, config.coffees)}
                    onChange={(e) =>
                      changeCoffee(c.id, { color: e.target.value })
                    }
                  />
                </label>
                {config.mode === "match" && (
                  <label className="attribute-row">
                    Full processing description
                    <input
                      value={c.processingDescription || ""}
                      maxLength={400}
                      placeholder="Optional — replaces processing labels in the reference"
                      onChange={(e) =>
                        changeCoffee(c.id, {
                          processingDescription: e.target.value,
                        })
                      }
                    />
                  </label>
                )}
                <label className="attribute-row">
                  Processing
                  <select
                    value={c.process}
                    onChange={(e) =>
                      changeCoffee(c.id, {
                        process: e.target.value as Coffee["process"],
                      })
                    }
                  >
                    {["washed", "honey", "natural"].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="attribute-row">
                  Fermentation
                  <select
                    value={c.fermentation}
                    onChange={(e) =>
                      changeCoffee(c.id, {
                        fermentation: e.target.value as Coffee["fermentation"],
                      })
                    }
                  >
                    {Object.entries(fermentationLabels).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {config.mode === "identify" &&
                  questions
                    .filter(
                      (q) =>
                        q.enabled &&
                        q.scope !== "event" &&
                        (!q.sampleIds ||
                          config.samples.some(
                            (s) =>
                              s.coffeeId === c.id &&
                              q.sampleIds!.includes(s.id),
                          )),
                    )
                    .map((q) =>
                      q.kind === "country" || q.kind === "continent" ? (
                        <label className="attribute-row" key={q.id}>
                          Correct {q.label}
                          <select
                            value={
                              q.options.some(
                                (o) =>
                                  o.id === c[q.kind as "country" | "continent"],
                              )
                                ? c[q.kind]
                                : ""
                            }
                            onChange={(e) =>
                              changeCoffee(c.id, { [q.kind]: e.target.value })
                            }
                          >
                            <option value="">Choose answer</option>
                            {q.options.map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : q.kind === "altitude" ? (
                        <div className="attribute-row" key={q.id}>
                          <label>
                            Actual altitude (m)
                            <input
                              type="number"
                              min={0}
                              max={6000}
                              value={c.altitude}
                              onChange={(e) =>
                                changeCoffee(c.id, {
                                  altitude: Number(e.target.value),
                                })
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
                                c.altitudeThreshold ??
                                config.fields.altitudeThreshold
                              }
                              onChange={(e) =>
                                changeCoffee(c.id, {
                                  altitudeThreshold: Number(e.target.value),
                                })
                              }
                            />
                          </label>
                        </div>
                      ) : q.kind === "decaf" ? (
                        <label className="attribute-row" key={q.id}>
                          Decaf?
                          <select
                            value={c.decaf ? "yes" : "no"}
                            onChange={(e) =>
                              changeCoffee(c.id, {
                                decaf: e.target.value === "yes",
                              })
                            }
                          >
                            <option value="yes">Yes</option>
                            <option value="no">No</option>
                          </select>
                        </label>
                      ) : q.kind === "custom" ? (
                        <fieldset className="tasting-question" key={q.id}>
                          <legend>Correct: {q.label}</legend>
                          <div>
                            {q.options.map((o) => (
                              <label key={o.id}>
                                <input
                                  type="checkbox"
                                  checked={c.answers?.[q.id] === o.id}
                                  onChange={() =>
                                    changeCoffee(c.id, {
                                      answers: { ...c.answers, [q.id]: o.id },
                                    })
                                  }
                                />
                                {o.label}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ) : null,
                    )}
                <label className="attribute-row">
                  Tasting notes
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={c.notes}
                    onChange={(e) =>
                      changeCoffee(c.id, { notes: e.target.value })
                    }
                  />
                </label>
              </div>
              <button
                className="button secondary"
                disabled={config.coffees.length === 1}
                onClick={() =>
                  patch({
                    coffees: config.coffees.filter((item) => item.id !== c.id),
                    samples: config.samples.filter((s) => s.coffeeId !== c.id),
                    questions: questions.map((q) => ({
                      ...q,
                      ...(config.samples.some(
                        (s) => s.coffeeId === c.id && s.id === q.afterSample,
                      )
                        ? { afterSample: "end" as const }
                        : {}),
                      ...(q.sampleIds
                        ? {
                            sampleIds: q.sampleIds.filter(
                              (id) =>
                                !config.samples.some(
                                  (s) => s.id === id && s.coffeeId === c.id,
                                ),
                            ),
                          }
                        : {}),
                    })),
                  })
                }
              >
                <Trash2 size={16} />
                Remove coffee & linked samples
              </button>
            </details>
          ))}
          <button
            className="button secondary wide"
            disabled={
              config.coffees.length >= 30 || config.samples.length >= 30
            }
            onClick={() => {
              const coffee = newCoffee(config.coffees.length);
              patch({
                coffees: [...config.coffees, coffee],
                samples: [
                  ...config.samples,
                  {
                    id: crypto.randomUUID(),
                    label: coffeeLabel(
                      config.samples.length,
                      config.labelStyle,
                    ),
                    coffeeId: coffee.id,
                  },
                ],
              });
            }}
          >
            <Plus size={16} />
            Add coffee
          </button>
        </section>
      </div>
      <aside className="tasting-setup-aside">
        <section className="tasting-panel">
          <h2>Blind sample labels</h2>
          <p className="small muted">Private answer key.</p>
          {config.samples.map((s, i) => (
            <div className="tasting-sample-key" key={s.id}>
              <label>
                Label
                <input
                  aria-label={`Sample ${i + 1} label`}
                  maxLength={3}
                  value={s.label}
                  onChange={(e) =>
                    patch({
                      samples: config.samples.map((item) =>
                        item.id === s.id
                          ? { ...item, label: e.target.value.toUpperCase() }
                          : item,
                      ),
                    })
                  }
                />
              </label>
              <label>
                Correct coffee
                <select
                  value={s.coffeeId}
                  onChange={(e) =>
                    patch({
                      samples: config.samples.map((item) =>
                        item.id === s.id
                          ? { ...item, coffeeId: e.target.value }
                          : item,
                      ),
                    })
                  }
                >
                  {config.coffees.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.roaster ? `${c.roaster} · ` : ""}
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="tasting-key-actions">
                {[-1, 1].map((d) => (
                  <button
                    className="icon-button"
                    key={d}
                    aria-label={`Move sample ${s.label} ${d < 0 ? "up" : "down"}`}
                    disabled={i + d < 0 || i + d >= config.samples.length}
                    onClick={() => {
                      const samples = [...config.samples];
                      [samples[i], samples[i + d]] = [
                        samples[i + d],
                        samples[i],
                      ];
                      patch({ samples });
                    }}
                  >
                    {d < 0 ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
        <section className="tasting-panel">
          <h2>Presentation</h2>
          <label>
            Intro text
            <textarea
              rows={3}
              maxLength={2000}
              value={presentation.intro}
              onChange={(e) =>
                patch({
                  presentation: { ...presentation, intro: e.target.value },
                })
              }
            />
          </label>
          {(
            [
              "showJoin",
              "showProgress",
              "showCoffees",
              "showFavourites",
              "showStandings",
            ] as const
          ).map((key) => (
            <label className="inline-check" key={key}>
              <input
                type="checkbox"
                checked={presentation[key]}
                onChange={(e) =>
                  patch({
                    presentation: { ...presentation, [key]: e.target.checked },
                  })
                }
              />
              {
                {
                  showJoin: "Join",
                  showProgress: "Progress",
                  showCoffees: "Coffee reveals",
                  showFavourites: "Favourites",
                  showStandings: "Standings",
                }[key]
              }
            </label>
          ))}
        </section>
      </aside>
      {q && (
        <Modal title={`Options: ${q.label}`} onClose={() => setEditing(null)}>
          <div className="stack">
            <label>
              Question label
              <input
                maxLength={160}
                value={q.label}
                onChange={(e) =>
                  changeQuestion(q.id, { label: e.target.value })
                }
              />
            </label>
            <label>
              Answer layout
              <select
                value={q.input}
                onChange={(e) =>
                  changeQuestion(q.id, {
                    input: e.target.value as "select" | "buttons",
                  })
                }
              >
                <option value="select">Dropdown</option>
                <option value="buttons">Multiple-choice buttons</option>
              </select>
            </label>
            {q.kind === "country" ? (
              <div className="country-option-list">
                {coffeeCountries.map((c) => (
                  <label key={c.id} className="inline-check">
                    <input
                      type="checkbox"
                      checked={q.options.some((o) => o.id === c.id)}
                      onChange={(e) =>
                        changeQuestion(q.id, {
                          options: e.target.checked
                            ? [...q.options, { id: c.id, label: c.name }]
                            : q.options.filter((o) => o.id !== c.id),
                        })
                      }
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            ) : null}
            {q.kind === "custom" && (
              <label>
                Question placement
                <select
                  value={q.scope || "sample"}
                  onChange={(e) =>
                    changeQuestion(
                      q.id,
                      e.target.value === "event"
                        ? {
                            scope: "event",
                            sampleIds: undefined,
                            blockTitle: q.blockTitle || "Bonus questions",
                            afterSample: q.afterSample || "end",
                          }
                        : {
                            scope: "sample",
                            blockTitle: undefined,
                            afterSample: undefined,
                          },
                    )
                  }
                >
                  <option value="sample">Within selected coffee samples</option>
                  <option value="event">Separate block · answer once</option>
                </select>
              </label>
            )}
            {q.scope === "event" ? (
              <div className="attribute-row">
                <label>
                  Block title
                  <input
                    maxLength={80}
                    value={q.blockTitle || ""}
                    onChange={(e) =>
                      changeQuestion(q.id, { blockTitle: e.target.value })
                    }
                  />
                </label>
                <label>
                  Block position
                  <select
                    value={q.afterSample || "end"}
                    onChange={(e) =>
                      changeQuestion(q.id, { afterSample: e.target.value })
                    }
                  >
                    <option value="start">Before coffees</option>
                    {config.samples.map((s) => (
                      <option key={s.id} value={s.id}>
                        After sample {s.label}
                      </option>
                    ))}
                    <option value="end">After all coffees</option>
                  </select>
                </label>
                <p className="small muted">
                  Questions with the same block title and position appear
                  together.
                </p>
              </div>
            ) : (
              <>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={!q.sampleIds}
                    onChange={(e) =>
                      changeQuestion(q.id, {
                        sampleIds: e.target.checked
                          ? undefined
                          : config.samples.map((s) => s.id),
                      })
                    }
                  />
                  Ask for every sample
                </label>
                {q.sampleIds && (
                  <div className="attribute-row">
                    {config.samples.map((s) => (
                      <label className="inline-check" key={s.id}>
                        <input
                          type="checkbox"
                          checked={q.sampleIds!.includes(s.id)}
                          onChange={(e) =>
                            changeQuestion(q.id, {
                              sampleIds: e.target.checked
                                ? [...q.sampleIds!, s.id]
                                : q.sampleIds!.filter((id) => id !== s.id),
                            })
                          }
                        />
                        {s.label}
                      </label>
                    ))}
                  </div>
                )}
              </>
            )}
            <QuestionAnswerKey
              key={q.id}
              config={config}
              question={q}
              onChange={changeCoffee}
              onQuestion={(value) => changeQuestion(q.id, value)}
              onEventKey={(value) =>
                patch({
                  eventAnswerKeys: { ...config.eventAnswerKeys, [q.id]: value },
                })
              }
            />
            <button className="button primary" onClick={() => setEditing(null)}>
              Done
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
