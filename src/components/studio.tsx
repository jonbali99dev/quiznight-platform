"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Copy,
  Coffee,
  Folder,
  Layers,
  LogOut,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { api, client, configured } from "@/lib/supabase";
import { sampleDeck, type Deck, type SessionSummary } from "@/lib/model";
import { Brand, Empty, Modal, Notice } from "./ui";
import { SlideView } from "./slide-view";
import { Editor } from "./editor";
import { Login } from "./login";
import type { TastingSummary } from "@/lib/tasting";
export function Studio() {
  const [create, setCreate] = useState(false);
  const [tastings, setTastings] = useState<TastingSummary[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]),
    [events, setEvents] = useState<SessionSummary[]>([]),
    [selected, setSelected] = useState<Deck | null>(null),
    [tab, setTab] = useState("decks"),
    [search, setSearch] = useState("");
  const [user, setUser] = useState<string | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [login, setLogin] = useState(false);
  const [launch, setLaunch] = useState<Deck | null>(null),
    [eventName, setEventName] = useState(""),
    [mode, setMode] = useState<"team" | "solo">("team");
  async function load() {
    if (!configured) return;
    try {
      const { data } = await client().auth.getUser();
      if (data.user && !data.user.is_anonymous) {
        setUser(data.user.email ?? "Host");
        const r = await api<{
          decks: Deck[];
          sessions: SessionSummary[];
          tastings?: TastingSummary[];
        }>("library");
        setDecks(r.decks);
        setEvents(r.sessions);
        setTastings(r.tastings || []);
      } else setUser(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function task(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function newDeck() {
    setSelected({
      id: crypto.randomUUID(),
      title: "Untitled quiz night",
      slides: sampleDeck(),
      updated_at: new Date().toISOString(),
      revision: 0,
    });
  }
  async function save(deck: Deck) {
    const d = await api<Deck>("save_deck", { deck });
    setSelected(d);
    await load();
    return d;
  }
  async function start() {
    if (!launch) return;
    await task(async () => {
      const s = await api<{ id: string }>("create_session", {
        deckId: launch.id,
        title: eventName || launch.title,
        mode,
        autoFlow: true,
      });
      window.location.href = `/host/${s.id}`;
    });
  }
  const loginForm = (
    <Login
      onSuccess={async () => {
        setLogin(false);
        await load();
      }}
    />
  );
  if (selected)
    return (
      <Editor
        deck={selected}
        onClose={() => {
          setSelected(null);
          void load();
        }}
        onSave={save}
        loggedIn={Boolean(user)}
        onLogin={() => setLogin(true)}
        loginDialog={
          login ? (
            <Modal title="Host sign in" onClose={() => setLogin(false)}>
              {loginForm}
            </Modal>
          ) : null
        }
      />
    );
  const shown = decks.filter((d) =>
    d.title.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="studio">
      <aside className="sidebar">
        <Brand />
        <nav>
          <button
            className={tab === "decks" ? "active" : ""}
            onClick={() => setTab("decks")}
          >
            <Layers size={19} />
            Events<span>{decks.length + tastings.length}</span>
          </button>
          <button
            className={tab === "events" ? "active" : ""}
            onClick={() => setTab("events")}
          >
            <Radio size={19} />
            Hosted events<span>{events.length}</span>
          </button>
          <button
            className={tab === "guide" ? "active" : ""}
            onClick={() => setTab("guide")}
          >
            <BookOpen size={19} />
            Host guide
          </button>
        </nav>
        <div className="sidebar-bottom">
          <a href="/join" className="participant-link">
            <Users size={18} />
            Join an event
            <ArrowUpRight size={16} />
          </a>
          <button
            className="account"
            onClick={() =>
              user
                ? void task(async () => {
                    await client().auth.signOut();
                    setUser(null);
                    setDecks([]);
                    setEvents([]);
                    setTastings([]);
                  })
                : setLogin(true)
            }
          >
            <span className="avatar">{user ? "JB" : "S"}</span>
            <span>
              <strong>{user ? "Your private studio" : "Host workspace"}</strong>
              <small>{user ? "Signed in" : "Sign in to save & host"}</small>
            </span>
            {user ? <LogOut size={16} /> : <ArrowRight size={16} />}
          </button>
        </div>
      </aside>
      <main className="studio-main">
        {tab === "decks" ? (
          <>
            <div className="page-heading">
              <div>
                <h1>Events</h1>
                <p>Presentations, quizzes and tastings.</p>
              </div>
              <button
                className="button primary"
                onClick={() => setCreate(true)}
              >
                <Plus size={19} />
                Create
              </button>
            </div>
            <div className="section-heading">
              <h2>
                Your setups{" "}
                <span className="count">{decks.length + tastings.length}</span>
              </h2>
              <label className="search">
                <Search size={17} />
                <input
                  placeholder="Find an event…"
                  aria-label="Find an event"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
            </div>
            {error && <Notice>{error}</Notice>}
            {!configured && (
              <Notice>
                Studio preview is ready. Add your Supabase environment variables
                to save decks and host online events.
              </Notice>
            )}
            <div className="deck-grid">
              {shown.map((d) => (
                <article className="deck-card" key={d.id}>
                  <button
                    className="deck-preview"
                    onClick={() => setSelected(d)}
                    aria-label={`Edit ${d.title}`}
                  >
                    <SlideView
                      slide={d.slides[0]}
                      settings={d.settings}
                      compact
                    />
                  </button>
                  <div className="deck-info">
                    <div>
                      <button
                        className="icon-button"
                        title="Duplicate deck"
                        onClick={() =>
                          void task(async () => {
                            await api("save_deck", {
                              deck: {
                                ...d,
                                id: crypto.randomUUID(),
                                title: `${d.title} · copy`,
                                revision: 0,
                              },
                            });
                            await load();
                          })
                        }
                      >
                        <Copy size={16} />
                      </button>
                    </div>
                    <span className="badge">Presentation quiz</span>
                    <h3>
                      <button onClick={() => setSelected(d)}>{d.title}</button>
                    </h3>
                    <p>
                      <Layers size={14} />
                      {d.slides.length} slides<span>·</span>
                      {new Date(d.updated_at).toLocaleDateString("en-AU")}
                    </p>
                    <div className="card-actions">
                      <button
                        className="button secondary"
                        onClick={() => setSelected(d)}
                      >
                        Edit deck
                      </button>
                      <button
                        className="button primary"
                        onClick={() => {
                          setLaunch(d);
                          setEventName(d.title);
                        }}
                      >
                        Host
                        <ArrowUpRight size={15} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Archive ${d.title}`}
                        onClick={() => {
                          if (
                            confirm(
                              `Archive “${d.title}”? Existing events remain available.`,
                            )
                          )
                            void task(async () => {
                              await api("archive_deck", { id: d.id });
                              await load();
                            });
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {tastings
                .filter((t) =>
                  t.title.toLowerCase().includes(search.toLowerCase()),
                )
                .map((t) => (
                  <article className="deck-card" key={t.id}>
                    <a
                      href={`/tastings/${t.id}${t.status === "draft" ? "/edit" : ""}`}
                      className="tasting-deck-cover"
                    >
                      <Coffee size={34} />
                      <strong>
                        {t.mode === "match"
                          ? "Blind coffee matching"
                          : "Processing identification"}
                      </strong>
                    </a>
                    <div className="deck-info">
                      <span className="badge">
                        {t.mode === "match"
                          ? "Coffee matching"
                          : "Processing identification"}
                      </span>
                      <h3>{t.title}</h3>
                      <p>
                        {t.status} ·{" "}
                        {new Date(t.created_at).toLocaleDateString("en-AU")}
                      </p>
                      <div className="card-actions">
                        {t.status === "draft" && (
                          <a
                            className="button secondary"
                            href={`/tastings/${t.id}/edit`}
                          >
                            Edit setup
                          </a>
                        )}
                        <a
                          className="button primary"
                          href={`/tastings/${t.id}`}
                        >
                          Host
                          <ArrowUpRight size={15} />
                        </a>
                        <button
                          className="icon-button"
                          aria-label={`Reuse ${t.title}`}
                          onClick={() =>
                            void task(async () => {
                              const r = await api<{ id: string }>(
                                "tasting_duplicate",
                                { id: t.id },
                              );
                              location.href = `/tastings/${r.id}/edit`;
                            })
                          }
                        >
                          <Copy size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              <button className="new-deck-card" onClick={() => setCreate(true)}>
                <span>
                  <Plus size={28} />
                </span>
                <strong>New event</strong>
                <b>
                  Create
                  <ArrowRight size={16} />
                </b>
              </button>
            </div>
          </>
        ) : tab === "events" ? (
          <>
            <div className="page-heading">
              <div>
                <h1>Hosted events</h1>
                <p>Manage sessions and results.</p>
              </div>
            </div>
            {events.length ? (
              <div className="event-list">
                {events.map((s) => (
                  <a href={`/host/${s.id}`} key={s.id} className="event-row">
                    <span className="event-icon">
                      <Radio />
                    </span>
                    <div>
                      <h3>{s.title}</h3>
                      <p>
                        {s.mode === "team"
                          ? "Team competition"
                          : "Solo competition"}{" "}
                        · {new Date(s.created_at).toLocaleDateString("en-AU")}
                      </p>
                    </div>
                    <span className="badge">{s.status}</span>
                    <strong>{s.code}</strong>
                    <ArrowRight />
                  </a>
                ))}
              </div>
            ) : (
              <Empty
                title="No sessions yet"
                body="Create a setup, then choose Host to run an event."
                action={
                  <button
                    className="button primary"
                    onClick={() => setTab("decks")}
                  >
                    Go to my decks
                  </button>
                }
              />
            )}
          </>
        ) : (
          <>
            <div className="page-heading">
              <div>
                <h1>Host guide</h1>
              </div>
            </div>
            <div className="guide-grid">
              {[
                [
                  "01",
                  "Choose a format",
                  "Create a presentation quiz, blind coffee matching event or processing identification tasting. Presentations suit hosted rounds; tasting forms work on phones without a shared screen.",
                ],
                [
                  "02",
                  "Set up the event",
                  "Add your content or coffees, check the answer key, choose the questions and points, and set the answering window. Enable coffee ratings if you want preference results.",
                ],
                [
                  "03",
                  "Check the participant view",
                  "Use Preview before hosting. Check the sample labels, images and choices on a phone. Make sure venue Wi-Fi or mobile reception works.",
                ],
                [
                  "04",
                  "Host",
                  "Choose Host and share the join code or QR. For quizzes, advance the slides and press Play for each timed question. For tastings, open the shared window and let participants submit at their own pace.",
                ],
                [
                  "05",
                  "Publish results",
                  "Close submissions or let the timer finish, then publish the results. Tasting scores use fixed points and submission time to break ties. Coffee ratings stay separate from competition scores.",
                ],
                [
                  "06",
                  "Share or run again",
                  "Create a results link after publication; names are hidden unless you include them. Export results for your records. Duplicate a setup to run it again with fresh entries.",
                ],
              ].map(([n, t, b]) => (
                <article key={n}>
                  <span>{n}</span>
                  <h2>{t}</h2>
                  <p>{b}</p>
                </article>
              ))}
            </div>
            <Notice>
              Participants need an internet connection. Private tasting notes
              stay on their device; device recovery transfers registration and
              submitted answers.
            </Notice>
          </>
        )}
      </main>
      {create && (
        <Modal title="Create an event" onClose={() => setCreate(false)}>
          <div className="create-type-grid">
            <button
              onClick={() => {
                setCreate(false);
                newDeck();
              }}
            >
              <Layers size={24} />
              <b>Presentation quiz</b>
              <small>Slides, timed questions, team scores and votes.</small>
            </button>
            <a href="/tastings/new?mode=match">
              <Coffee size={24} />
              <b>Blind coffee matching</b>
              <small>Match labelled samples to a coffee reference list.</small>
            </a>
            <a href="/tastings/new?mode=identify">
              <Coffee size={24} />
              <b>Processing identification</b>
              <small>
                Guess processing, origin and other sample attributes.
              </small>
            </a>
          </div>
        </Modal>
      )}
      {login && (
        <Modal title="Host sign in" onClose={() => setLogin(false)}>
          {loginForm}
        </Modal>
      )}
      {launch && (
        <Modal title="Create event" onClose={() => setLaunch(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void start();
            }}
          >
            <label>
              Event name
              <input
                value={eventName}
                required
                maxLength={160}
                onChange={(e) => setEventName(e.target.value)}
              />
            </label>
            <label>
              Competition format
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as "team" | "solo")}
              >
                <option value="team">Teams · one phone per team</option>
                <option value="solo">Solo · one phone per competitor</option>
              </select>
            </label>
            <p className="muted">
              This event keeps its own copy of the deck. Your template stays
              reusable.
            </p>
            {error && <Notice>{error}</Notice>}
            <button className="button primary" disabled={busy}>
              Create event
              <ArrowRight size={18} />
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
