"use client";
import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { SortableCoffee } from "./sortable-coffee";
import { LogoUpload } from "./logo-upload";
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
  blockSettings,
  type TastingQuestion,
} from "@/lib/tasting-questions";
import { Modal } from "../ui";
import { EventThemePicker } from "../event-theme-picker";
import { QuestionBlocksEditor } from "./question-blocks-editor";
import { QuestionAnswerKey } from "./question-answer-key";
import { TastingPrintCards } from "./tasting-print-cards";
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
  const { questions, questionBlocks: blocks } = blockSettings(config);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  function reorderCoffee(event: DragEndEvent) {
    if (!event.over || event.active.id === event.over.id) return;
    const from = config.samples.findIndex((s) => s.id === event.active.id),
      to = config.samples.findIndex((s) => s.id === event.over!.id);
    if (from < 0 || to < 0) return;
    patch({
      samples: arrayMove(config.samples, from, to).map((sample, index) => ({
        ...sample,
        label: coffeeLabel(index, config.labelStyle),
      })),
    });
  }
  const [editing, setEditing] = useState<string | null>(null),
    q = questions.find((q) => q.id === editing);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const patch = (p: Partial<TastingConfig>) => {
    const next = { ...config, questions, questionBlocks: blocks, ...p };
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
  const presentation: NonNullable<TastingConfig["presentation"]> =
    config.presentation || {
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
        <QuestionBlocksEditor
          config={{ ...config, questions, questionBlocks: blocks }}
          onChange={onChange}
          onEdit={setEditing}
        />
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
          <TastingPrintCards config={config} title={title} />
          <p className="small muted">
            Colours follow each coffee through selections and results. Correct
            matches stay private until reveal.
          </p>
          <DndContext sensors={sensors} onDragEnd={reorderCoffee}>
            <SortableContext
              items={config.samples.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              {[
                ...config.samples.map((sample) => ({
                  sample,
                  coffee: config.coffees.find((c) => c.id === sample.coffeeId)!,
                })),
                ...config.coffees
                  .filter(
                    (c) =>
                      !config.samples.some(
                        (sample) => sample.coffeeId === c.id,
                      ),
                  )
                  .map((coffee) => ({ sample: undefined, coffee })),
              ].map(({ sample, coffee: c }, i) => (
                <SortableCoffee
                  key={sample?.id || c.id}
                  id={sample?.id || c.id}
                  label={sample?.label || "Reference"}
                  color={coffeeColor(c.id, config.coffees)}
                  movable={!!sample}
                >
                  <summary>
                    <span className="sample-order-badge">
                      {sample?.label || "Reference"}
                    </span>
                    {c.roaster ? `${c.roaster} · ` : ""}
                    {c.name}
                    {sample && (
                      <span className="coffee-order-actions">
                        {[-1, 1].map((d) => (
                          <button
                            type="button"
                            className="icon-button"
                            key={d}
                            aria-label={`Move sample ${sample.label} ${d < 0 ? "up" : "down"}`}
                            disabled={
                              i + d < 0 || i + d >= config.samples.length
                            }
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              const samples = [...config.samples];
                              [samples[i], samples[i + d]] = [
                                samples[i + d],
                                samples[i],
                              ];
                              patch({
                                samples: samples.map((v, n) => ({
                                  ...v,
                                  label: coffeeLabel(n, config.labelStyle),
                                })),
                              });
                            }}
                          >
                            {d < 0 ? (
                              <ArrowUp size={16} />
                            ) : (
                              <ArrowDown size={16} />
                            )}
                          </button>
                        ))}
                      </span>
                    )}
                  </summary>
                  {sample && (
                    <div className="tasting-sample-order">
                      <label>
                        Correct coffee
                        <select
                          value={sample.coffeeId}
                          onChange={(e) =>
                            patch({
                              samples: config.samples.map((v) =>
                                v.id === sample.id
                                  ? { ...v, coffeeId: e.target.value }
                                  : v,
                              ),
                            })
                          }
                        >
                          {config.coffees.map((v) => (
                            <option value={v.id} key={v.id}>
                              {v.roaster ? `${v.roaster} · ` : ""}
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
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
                            fermentation: e.target
                              .value as Coffee["fermentation"],
                          })
                        }
                      >
                        {Object.entries(fermentationLabels).map(
                          ([id, label]) => (
                            <option key={id} value={id}>
                              {label}
                            </option>
                          ),
                        )}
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
                                      o.id ===
                                      c[q.kind as "country" | "continent"],
                                  )
                                    ? c[q.kind]
                                    : ""
                                }
                                onChange={(e) =>
                                  changeCoffee(c.id, {
                                    [q.kind]: e.target.value,
                                  })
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
                                          answers: {
                                            ...c.answers,
                                            [q.id]: o.id,
                                          },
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
                    disabled={
                      config.coffees.length === 1 ||
                      config.samples.every((s) => s.coffeeId === c.id)
                    }
                    onClick={() =>
                      patch({
                        coffees: config.coffees.filter(
                          (item) => item.id !== c.id,
                        ),
                        samples: config.samples.filter(
                          (s) => s.coffeeId !== c.id,
                        ),
                        questionBlocks: blocks.map((b) =>
                          config.samples.some(
                            (s) =>
                              s.coffeeId === c.id && s.id === b.afterSample,
                          )
                            ? { ...b, afterSample: "end" }
                            : b,
                        ),
                        questions: questions.map((q) => ({
                          ...q,
                          ...(config.samples.some(
                            (s) =>
                              s.coffeeId === c.id && s.id === q.afterSample,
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
                </SortableCoffee>
              ))}
            </SortableContext>
          </DndContext>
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
        <details className="tasting-panel settings-group" open>
          <summary>Theme & participant display</summary>
          <EventThemePicker
            value={config.eventTheme}
            onChange={(eventTheme) => patch({ eventTheme })}
          />
          <label>
            Sample images
            <select
              value={
                config.sampleIconSet ??
                (config.eventTheme === "halloween" ? "halloween" : "none")
              }
              onChange={(e) =>
                patch({ sampleIconSet: e.target.value as "none" | "halloween" })
              }
            >
              <option value="none">Letters / numbers</option>
              <option value="halloween">Halloween icons</option>
            </select>
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={config.participantIcons ?? false}
              onChange={(e) => patch({ participantIcons: e.target.checked })}
            />
            Let participants choose a character
          </label>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={config.personalNotes ?? true}
              onChange={(e) => patch({ personalNotes: e.target.checked })}
            />
            Personal notes on phones
          </label>
        </details>
        <details className="tasting-panel settings-group" open>
          <summary>
            {config.mode === "identify"
              ? "Coffee questions & points"
              : "Matching points"}
          </summary>
          <p className="small muted">
            {config.mode === "identify"
              ? "Set default points per question. Options & answers lets you override points for individual correct options. Incorrect answers earn zero."
              : "Set a default below, then override individual coffees if needed. Blank overrides use the default. Incorrect matches earn zero; earliest submission breaks ties."}
          </p>
          {config.mode === "identify" ? (
            <>
              <div className="question-rows">
                {questions
                  .filter((q) => q.scope !== "event")
                  .map((q, index) => (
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
                          aria-label={`${q.label} points`}
                          onChange={(e) =>
                            changeQuestion(q.id, {
                              points: Number(e.target.value),
                            })
                          }
                        />
                        <small>pts</small>
                      </label>
                      <div className="question-setting-actions">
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
                              index + direction >=
                                questions.filter(
                                  (item) => item.scope !== "event",
                                ).length
                            }
                            onClick={() => {
                              const peers = questions.filter(
                                (item) => item.scope !== "event",
                              );
                              const a = questions.indexOf(q),
                                b = questions.indexOf(peers[index + direction]);
                              const reordered = [...questions];
                              [reordered[a], reordered[b]] = [
                                reordered[b],
                                reordered[a],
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
                    </div>
                  ))}
              </div>
            </>
          ) : (
            <>
              <label className="attribute-row">
                Points per correct match
                <input
                  type="number"
                  min={0}
                  max={1000}
                  value={config.points.match}
                  onChange={(e) =>
                    patch({
                      points: {
                        ...config.points,
                        match: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
              {config.coffees.map((coffee) => (
                <label key={coffee.id}>
                  Match points:{" "}
                  {[coffee.roaster, coffee.name].filter(Boolean).join(" · ")}
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={coffee.matchPoints ?? ""}
                    placeholder={`Default (${config.points.match})`}
                    onChange={(e) =>
                      changeCoffee(coffee.id, {
                        matchPoints:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  />
                </label>
              ))}
            </>
          )}
        </details>
        <details className="tasting-panel settings-group">
          <summary className="settings-switch-heading">
            <span>Coffee favourites</span>
            <input
              type="checkbox"
              aria-label="Enable coffee ratings"
              checked={config.ratings || false}
              onChange={(e) => patch({ ratings: e.target.checked })}
              onClick={(e) => e.stopPropagation()}
            />
          </summary>
          {config.ratings && (
            <>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={config.negativeRatings !== false}
                  onChange={(e) => patch({ negativeRatings: e.target.checked })}
                />
                Allow dislikes
              </label>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={
                    presentation.showDislikes ??
                    config.negativeRatings !== false
                  }
                  onChange={(e) =>
                    patch({
                      presentation: {
                        ...presentation,
                        showDislikes: e.target.checked,
                      },
                    })
                  }
                />
                Show dislike totals in results
              </label>
              <p className="small muted">
                6 positive
                {config.negativeRatings !== false ? " and 6 negative" : ""}{" "}
                points per participant. Up to 3 per sample. Ratings don’t change
                quiz scores.
              </p>
            </>
          )}
          <label>
            Favourite coffees to display
            <input
              type="number"
              min={1}
              max={30}
              value={presentation.favouriteLimit ?? 3}
              onChange={(e) =>
                patch({
                  presentation: {
                    ...presentation,
                    favouriteLimit: Number(e.target.value),
                  },
                })
              }
            />
          </label>
        </details>
        <details className="tasting-panel settings-group">
          <summary className="settings-switch-heading">
            <span>Presentation & reveals</span>
            <input
              type="checkbox"
              aria-label="Presenter-controlled reveals"
              checked={presentation.manualReveal ?? false}
              onChange={(e) =>
                patch({
                  presentation: {
                    ...presentation,
                    manualReveal: e.target.checked,
                  },
                })
              }
              onClick={(e) => e.stopPropagation()}
            />
          </summary>
          <label>
            Contestants to display
            <input
              type="number"
              min={1}
              max={50}
              value={presentation.standingsLimit ?? 15}
              onChange={(e) =>
                patch({
                  presentation: {
                    ...presentation,
                    standingsLimit: Number(e.target.value),
                  },
                })
              }
            />
          </label>
          {presentation.manualReveal && (
            <label>
              Top places to reveal individually
              <input
                type="number"
                min={0}
                max={15}
                value={presentation.individualReveals ?? 3}
                onChange={(e) =>
                  patch({
                    presentation: {
                      ...presentation,
                      individualReveals: Number(e.target.value),
                    },
                  })
                }
              />
              <small>
                Lower visible places appear together. Tied places reveal
                together, counting down to first.
              </small>
            </label>
          )}
          <p className="small muted">
            Host and sponsor logos appear on the projector and participant
            answer page. Upload an image or use a public HTTPS image link.
          </p>
          {(presentation.partnerLogos || []).map((logo, index) => (
            <div className="partner-logo-setting" key={index}>
              <label>
                Name
                <input
                  maxLength={60}
                  value={logo.name}
                  onChange={(e) =>
                    patch({
                      presentation: {
                        ...presentation,
                        partnerLogos: presentation.partnerLogos?.map(
                          (item, i) =>
                            i === index
                              ? { ...item, name: e.target.value }
                              : item,
                        ),
                      },
                    })
                  }
                />
              </label>
              <LogoUpload
                onBusy={setUploadingLogo}
                onUpload={(url, filename) =>
                  patch({
                    presentation: {
                      ...presentation,
                      partnerLogos: presentation.partnerLogos?.map((item, i) =>
                        i === index
                          ? { ...item, url, name: item.name || filename }
                          : item,
                      ),
                    },
                  })
                }
              />
              {logo.url && /^https:\/\//i.test(logo.url) && (
                <img
                  className="partner-logo-preview"
                  src={logo.url}
                  alt={logo.name || "Logo preview"}
                />
              )}
              <label>
                Image URL
                <input
                  type="url"
                  value={logo.url}
                  onChange={(e) =>
                    patch({
                      presentation: {
                        ...presentation,
                        partnerLogos: presentation.partnerLogos?.map(
                          (item, i) =>
                            i === index
                              ? { ...item, url: e.target.value }
                              : item,
                        ),
                      },
                    })
                  }
                />
              </label>
              <button
                type="button"
                className="button secondary"
                disabled={uploadingLogo}
                onClick={() =>
                  patch({
                    presentation: {
                      ...presentation,
                      partnerLogos: presentation.partnerLogos?.filter(
                        (_, i) => i !== index,
                      ),
                    },
                  })
                }
              >
                Remove logo
              </button>
            </div>
          ))}
          {(presentation.partnerLogos?.length || 0) < 4 && (
            <button
              type="button"
              className="button secondary"
              disabled={uploadingLogo}
              onClick={() =>
                patch({
                  presentation: {
                    ...presentation,
                    partnerLogos: [
                      ...(presentation.partnerLogos || []),
                      { name: "", url: "" },
                    ],
                  },
                })
              }
            >
              Add host or sponsor logo
            </button>
          )}
          <label>
            Card layout
            <select
              value={presentation.cardLayout || "fit"}
              onChange={(e) =>
                patch({
                  presentation: {
                    ...presentation,
                    cardLayout: e.target.value as "fit" | "paged",
                  },
                })
              }
            >
              <option value="fit">Fit all coffees</option>
              <option value="paged">Page through coffees</option>
            </select>
          </label>
          {presentation.cardLayout === "paged" && (
            <label>
              Cards per page
              <select
                value={presentation.cardsPerPage || 6}
                onChange={(e) =>
                  patch({
                    presentation: {
                      ...presentation,
                      cardsPerPage: Number(e.target.value) as 4 | 6 | 9,
                    },
                  })
                }
              >
                {[4, 6, 9].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Footer text
            <input
              maxLength={300}
              value={presentation.footer || ""}
              onChange={(e) =>
                patch({
                  presentation: { ...presentation, footer: e.target.value },
                })
              }
            />
          </label>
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
        </details>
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
                    input: e.target.value as TastingQuestion["input"],
                  })
                }
              >
                {q.input === "text" ? (
                  <option value="text">Written response</option>
                ) : (
                  <>
                    <option value="select">Dropdown</option>
                    <option value="buttons">Multiple-choice buttons</option>
                  </>
                )}
              </select>
            </label>
            <label>
              Points
              <input
                type="number"
                min={0}
                max={1000}
                disabled={q.marking === "unscored"}
                value={q.points}
                onChange={(e) =>
                  changeQuestion(q.id, { points: Number(e.target.value) })
                }
              />
            </label>
            {q.input === "text" && (
              <label>
                Marking
                <select
                  value={q.marking || "unscored"}
                  onChange={(e) =>
                    changeQuestion(q.id, {
                      marking: e.target.value as "automatic" | "unscored",
                      points:
                        e.target.value === "unscored"
                          ? 0
                          : Math.max(1, q.points),
                    })
                  }
                >
                  <option value="unscored">Unscored written response</option>
                  <option value="automatic">
                    Automatic · accepted answers
                  </option>
                </select>
              </label>
            )}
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
            {q.kind === "custom" && q.input !== "text" && (
              <label>
                Question placement
                <select
                  value={q.scope || "sample"}
                  onChange={(e) => {
                    const blockId = blocks[0]?.id || crypto.randomUUID();
                    patch({
                      questionBlocks:
                        e.target.value === "event" && !blocks.length
                          ? [
                              {
                                id: blockId,
                                title: "Bonus questions",
                                afterSample: "end",
                              },
                            ]
                          : blocks,
                      questions: questions.map((item) =>
                        item.id !== q.id
                          ? item
                          : {
                              ...item,
                              ...(e.target.value === "event"
                                ? {
                                    scope: "event" as const,
                                    blockId,
                                    sampleIds: undefined,
                                    blockTitle:
                                      q.blockTitle || "Bonus questions",
                                    afterSample: q.afterSample || "end",
                                  }
                                : {
                                    scope: "sample" as const,
                                    blockId: undefined,
                                    blockTitle: undefined,
                                    afterSample: undefined,
                                  }),
                            },
                      ),
                    });
                  }}
                >
                  <option value="sample">Within selected coffee samples</option>
                  <option value="event">Separate block · answer once</option>
                </select>
              </label>
            )}
            {q.scope === "event" ? (
              <label>
                Question block
                <select
                  value={q.blockId || ""}
                  onChange={(e) =>
                    changeQuestion(q.id, { blockId: e.target.value })
                  }
                >
                  {blocks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                </select>
              </label>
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
