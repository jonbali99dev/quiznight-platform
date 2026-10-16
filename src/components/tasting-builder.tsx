"use client";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { api, client } from "@/lib/supabase";
import {
  coffeeLabel,
  continents,
  fermentations,
  newCoffee,
  newTastingConfig,
  processes,
  publicTastingConfig,
  tastingConfigSchema,
  type Coffee,
  type TastingConfig,
  type TastingEvent,
  type TastingState,
} from "@/lib/tasting";
import countryOptions from "@/lib/country-options.json";
import { Modal, Notice } from "./ui";
import { Login } from "./login";
import { TastingForm } from "./tasting-form";
export function TastingBuilder({ id }: { id?: string }) {
  const [config, setConfig] = useState<TastingConfig | null>(null),
    [eventId, setEventId] = useState(""),
    [title, setTitle] = useState("Untitled tasting"),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [login, setLogin] = useState(false),
    [preview, setPreview] = useState(false),
    [previewState, setPreviewState] = useState<TastingState | null>(null),
    [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        if (id) {
          const s = await api<TastingState>("tasting_state", { id });
          if (!s.owner || !s.hostConfig)
            throw Error("Only the organiser can edit this tasting.");
          if (s.status !== "draft")
            throw Error(
              "This tasting has started. Duplicate it from its dashboard to make changes.",
            );
          if (active) {
            setConfig(s.hostConfig);
            setTitle(s.title);
            setRevision(s.revision);
            setEventId(s.id);
          }
        } else {
          let draft: null | {
            config: TastingConfig;
            title: string;
            id: string;
          } = null;
          try {
            const raw = JSON.parse(
              localStorage.getItem("tasting-new-setup") || "null",
            );
            if (raw && tastingConfigSchema.safeParse(raw.config).success)
              draft = raw;
          } catch {}
          if (active) {
            setConfig(draft?.config || newTastingConfig());
            setTitle(draft?.title || "Untitled tasting");
            setEventId(draft?.id || crypto.randomUUID());
          }
        }
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!id && ready && config)
      try {
        localStorage.setItem(
          "tasting-new-setup",
          JSON.stringify({ id: eventId, title, config }),
        );
      } catch {}
  }, [id, ready, config, eventId, title]);
  function change<K extends keyof TastingConfig>(
    key: K,
    value: TastingConfig[K],
  ) {
    setConfig((c) => (c ? { ...c, [key]: value } : c));
  }
  function coffeeChange(coffeeId: string, patch: Partial<Coffee>) {
    setConfig((c) =>
      c
        ? {
            ...c,
            coffees: c.coffees.map((item) =>
              item.id === coffeeId ? { ...item, ...patch } : item,
            ),
          }
        : c,
    );
  }
  async function save() {
    if (!config) return;
    setBusy(true);
    setError("");
    try {
      const result = tastingConfigSchema.safeParse(config);
      if (!result.success) throw Error(result.error.issues[0].message);
      const { data } = await client().auth.getUser();
      if (!data.user || data.user.is_anonymous) {
        setLogin(true);
        return;
      }
      const saved = await api<TastingEvent>("tasting_save", {
        event: { id: eventId, title, revision, config: result.data },
      });
      if (!id) localStorage.removeItem("tasting-new-setup");
      location.href = `/tastings/${saved.id}`;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function openPreview() {
    if (!config) return;
    const now = Date.now();
    setPreviewState({
      id: eventId,
      title,
      code: "PREVIEW",
      mode: config.mode,
      status: "open",
      revision,
      serverTime: new Date(now).toISOString(),
      openedAt: new Date(now).toISOString(),
      deadline: new Date(now + config.durationMinutes * 60000).toISOString(),
      config: publicTastingConfig(config),
      entryCount: 1,
      submittedCount: 0,
      standings: [],
      entry: {
        id: "preview",
        name: "Preview participant",
        email: "",
        submittedAt: null,
        answers: [],
      },
    });
    setPreview(true);
  }
  return (
    <main className="tasting-builder">
      <header className="tasting-toolbar">
        <a href={id ? `/tastings/${id}` : "/"} className="button secondary">
          Back
        </a>
        <h1>Tasting setup</h1>
        <button
          className="button secondary"
          disabled={!config}
          onClick={openPreview}
        >
          Preview phone
        </button>
        <button
          className="button primary"
          disabled={busy || !config}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save tasting"}
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      {!ready ? (
        <p>Loading setup…</p>
      ) : (
        config && (
          <div className="tasting-setup-grid">
            <div className="tasting-setup-main">
              <section className="tasting-panel">
                <h2>Event</h2>
                <label>
                  Event name
                  <input
                    value={title}
                    maxLength={160}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <div className="tasting-template-options">
                  <button
                    className={config.mode === "identify" ? "selected" : ""}
                    aria-pressed={config.mode === "identify"}
                    onClick={() => change("mode", "identify")}
                  >
                    <b>Identify processing</b>
                    <span>Guess how each blind sample was produced.</span>
                  </button>
                  <button
                    className={config.mode === "match" ? "selected" : ""}
                    aria-pressed={config.mode === "match"}
                    onClick={() => change("mode", "match")}
                  >
                    <b>Match the coffees</b>
                    <span>Match sample labels to a shared coffee list.</span>
                  </button>
                </div>
                <div className="tasting-fields">
                  <label>
                    Duration (minutes)
                    <input
                      type="number"
                      min={5}
                      max={180}
                      value={config.durationMinutes}
                      onChange={(e) =>
                        change("durationMinutes", Number(e.target.value))
                      }
                    />
                  </label>
                  <label>
                    Sample labels
                    <select
                      value={config.labelStyle}
                      onChange={(e) => {
                        const style = e.target.value as "letters" | "numbers";
                        setConfig({
                          ...config,
                          labelStyle: style,
                          samples: config.samples.map((s, i) => ({
                            ...s,
                            label: coffeeLabel(i, style),
                          })),
                        });
                      }}
                    >
                      <option value="letters">Letters: A, B, C</option>
                      <option value="numbers">Numbers: 1, 2, 3</option>
                    </select>
                  </label>
                </div>
                <label>
                  Participant instructions
                  <textarea
                    rows={3}
                    maxLength={3000}
                    value={config.instructions}
                    onChange={(e) => change("instructions", e.target.value)}
                    placeholder="How to approach the table, sample order, and anything participants should know."
                  />
                </label>
              </section>
              <section className="tasting-panel">
                <h2>Questions & points</h2>
                <p className="small muted">
                  Fixed points. Earlier final submissions break tied scores. The
                  window stays open until its deadline or you close it.
                </p>
                {config.mode === "match" ? (
                  <label>
                    Points per correct match
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={config.points.match}
                      onChange={(e) =>
                        change("points", {
                          ...config.points,
                          match: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                ) : (
                  <>
                    <div className="tasting-fields">
                      {(["process", "fermentation", "altitude"] as const).map(
                        (field) => (
                          <div key={field} className="tasting-question-setting">
                            <label className="check-label">
                              <input
                                type="checkbox"
                                checked={config.fields[field]}
                                onChange={(e) =>
                                  change("fields", {
                                    ...config.fields,
                                    [field]: e.target.checked,
                                  })
                                }
                              />
                              {field === "process"
                                ? "Washed / honey / natural"
                                : field === "fermentation"
                                  ? "Traditional / advanced fermentation"
                                  : "Higher / lower altitude"}
                            </label>
                            {config.fields[field] && (
                              <label>
                                Points
                                <input
                                  type="number"
                                  min={0}
                                  max={1000}
                                  value={config.points[field]}
                                  onChange={(e) =>
                                    change("points", {
                                      ...config.points,
                                      [field]: Number(e.target.value),
                                    })
                                  }
                                />
                              </label>
                            )}
                          </div>
                        ),
                      )}
                    </div>
                    <div className="tasting-fields">
                      <label>
                        Origin prompt
                        <select
                          value={config.fields.origin}
                          onChange={(e) =>
                            change("fields", {
                              ...config.fields,
                              origin: e.target
                                .value as TastingConfig["fields"]["origin"],
                            })
                          }
                        >
                          <option value="none">Off</option>
                          <option value="country">Country</option>
                          <option value="continent">Continent</option>
                        </select>
                      </label>
                      {config.fields.origin !== "none" && (
                        <label>
                          Origin points
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            value={config.points.origin}
                            onChange={(e) =>
                              change("points", {
                                ...config.points,
                                origin: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      )}
                      {config.fields.altitude && (
                        <label>
                          Altitude threshold (m)
                          <input
                            type="number"
                            min={0}
                            max={6000}
                            value={config.fields.altitudeThreshold}
                            onChange={(e) =>
                              change("fields", {
                                ...config.fields,
                                altitudeThreshold: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      )}
                    </div>
                  </>
                )}
              </section>
              <section className="tasting-panel">
                <div className="section-heading">
                  <h2>Coffees</h2>
                  <button
                    className="button secondary"
                    disabled={
                      config.coffees.length >= 30 || config.samples.length >= 30
                    }
                    onClick={() => {
                      const c = newCoffee(config.coffees.length);
                      setConfig({
                        ...config,
                        coffees: [...config.coffees, c],
                        samples: [
                          ...config.samples,
                          {
                            id: crypto.randomUUID(),
                            label: coffeeLabel(
                              config.samples.length,
                              config.labelStyle,
                            ),
                            coffeeId: c.id,
                          },
                        ],
                      });
                    }}
                  >
                    <Plus size={16} />
                    Add coffee
                  </button>
                </div>
                <p className="small muted">
                  {config.mode === "identify"
                    ? "Coffee details and correct answers stay private until you publish results."
                    : "Roaster, origin, processing, varietal and tasting notes appear in the coffee reference. Sample matches stay private."}
                </p>
                {config.coffees.map((coffee, i) => (
                  <details
                    key={coffee.id}
                    className="tasting-coffee-editor"
                    open={i === 0}
                  >
                    <summary>
                      {i + 1}. {coffee.roaster ? `${coffee.roaster} · ` : ""}
                      {coffee.name}
                    </summary>
                    <div className="tasting-fields">
                      <label>
                        Coffee name
                        <input
                          maxLength={160}
                          value={coffee.name}
                          onChange={(e) =>
                            coffeeChange(coffee.id, { name: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Roaster
                        <input
                          maxLength={120}
                          value={coffee.roaster}
                          onChange={(e) =>
                            coffeeChange(coffee.id, { roaster: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Origin details
                        <input
                          maxLength={240}
                          value={coffee.origin}
                          placeholder="Region, farm or producer"
                          onChange={(e) =>
                            coffeeChange(coffee.id, { origin: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Varietal
                        <input
                          maxLength={240}
                          value={coffee.varietal}
                          onChange={(e) =>
                            coffeeChange(coffee.id, {
                              varietal: e.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        Processing
                        <select
                          value={coffee.process}
                          onChange={(e) =>
                            coffeeChange(coffee.id, {
                              process: e.target.value as Coffee["process"],
                            })
                          }
                        >
                          {processes.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Fermentation
                        <select
                          value={coffee.fermentation}
                          onChange={(e) =>
                            coffeeChange(coffee.id, {
                              fermentation: e.target
                                .value as Coffee["fermentation"],
                            })
                          }
                        >
                          {fermentations.map((p) => (
                            <option key={p} value={p}>
                              {p === "advanced"
                                ? "Extended / advanced"
                                : "Traditional"}
                            </option>
                          ))}
                        </select>
                      </label>
                      {config.mode === "identify" &&
                        config.fields.origin === "country" && (
                          <label>
                            Correct country
                            <select
                              value={coffee.country}
                              onChange={(e) =>
                                coffeeChange(coffee.id, {
                                  country: e.target.value,
                                })
                              }
                            >
                              {countryOptions.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      {config.mode === "identify" &&
                        config.fields.origin === "continent" && (
                          <label>
                            Correct continent
                            <select
                              value={coffee.continent}
                              onChange={(e) =>
                                coffeeChange(coffee.id, {
                                  continent: e.target
                                    .value as Coffee["continent"],
                                })
                              }
                            >
                              {continents.map((c) => (
                                <option key={c}>{c}</option>
                              ))}
                            </select>
                          </label>
                        )}
                      {config.mode === "identify" && config.fields.altitude && (
                        <label>
                          Actual altitude (m)
                          <input
                            type="number"
                            min={0}
                            max={6000}
                            value={coffee.altitude}
                            onChange={(e) =>
                              coffeeChange(coffee.id, {
                                altitude: Number(e.target.value),
                              })
                            }
                          />
                        </label>
                      )}
                    </div>
                    <label>
                      Tasting notes
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={coffee.notes}
                        onChange={(e) =>
                          coffeeChange(coffee.id, { notes: e.target.value })
                        }
                      />
                    </label>
                    <button
                      className="button secondary"
                      disabled={config.coffees.length === 1}
                      onClick={() => {
                        setConfig({
                          ...config,
                          coffees: config.coffees.filter(
                            (c) => c.id !== coffee.id,
                          ),
                          samples: config.samples.filter(
                            (s) => s.coffeeId !== coffee.id,
                          ),
                        });
                      }}
                    >
                      <Trash2 size={16} />
                      Remove coffee & linked samples
                    </button>
                  </details>
                ))}
              </section>
            </div>
            <aside className="tasting-setup-aside">
              <section className="tasting-panel">
                <h2>Blind sample labels</h2>
                <p className="small muted">
                  Private answer key. Match each label on the table to its
                  coffee.
                </p>
                {config.samples.map((s, i) => (
                  <div className="tasting-sample-key" key={s.id}>
                    <label>
                      Label
                      <input
                        aria-label={`Sample ${i + 1} label`}
                        maxLength={3}
                        value={s.label}
                        onChange={(e) =>
                          change(
                            "samples",
                            config.samples.map((item) =>
                              item.id === s.id
                                ? {
                                    ...item,
                                    label: e.target.value.toUpperCase(),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Correct coffee
                      <select
                        value={s.coffeeId}
                        onChange={(e) =>
                          change(
                            "samples",
                            config.samples.map((item) =>
                              item.id === s.id
                                ? { ...item, coffeeId: e.target.value }
                                : item,
                            ),
                          )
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
                      <button
                        className="icon-button"
                        aria-label={`Move sample ${s.label} up`}
                        disabled={i === 0}
                        onClick={() => {
                          const list = [...config.samples];
                          [list[i - 1], list[i]] = [list[i], list[i - 1]];
                          change("samples", list);
                        }}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Move sample ${s.label} down`}
                        disabled={i === config.samples.length - 1}
                        onClick={() => {
                          const list = [...config.samples];
                          [list[i + 1], list[i]] = [list[i], list[i + 1]];
                          change("samples", list);
                        }}
                      >
                        <ArrowDown size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
              <section className="tasting-panel">
                <h2>Hosting</h2>
                <ol>
                  <li>Save and share the join code.</li>
                  <li>Start the shared answering window.</li>
                  <li>Close early or let the timer finish.</li>
                  <li>Publish the answers and standings.</li>
                </ol>
                <p className="small muted">
                  Participants need name and email, without verification. No
                  shared screen required.
                </p>
              </section>
            </aside>
          </div>
        )
      )}
      {login && (
        <Modal title="Host sign in" onClose={() => setLogin(false)}>
          <Login
            onSuccess={async () => {
              setLogin(false);
              await save();
            }}
          />
        </Modal>
      )}
      {preview && previewState && (
        <Modal title="Participant preview" onClose={() => setPreview(false)}>
          <div className="tasting-phone-preview">
            <TastingForm
              key={previewState.id + previewState.openedAt}
              state={previewState}
              refresh={async () => {}}
              storagePrefix="tasting-preview"
              previewSubmit={async (answers) =>
                setPreviewState((s) =>
                  s
                    ? {
                        ...s,
                        submittedCount: 1,
                        entry: {
                          ...s.entry!,
                          answers,
                          submittedAt: new Date().toISOString(),
                        },
                      }
                    : s,
                )
              }
            />
          </div>
        </Modal>
      )}
    </main>
  );
}
