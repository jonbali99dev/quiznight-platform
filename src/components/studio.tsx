"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Coffee,
  Layers,
  LogOut,
  Plus,
  Radio,
  Search,
  Users,
} from "lucide-react";
import { api, client, configured } from "@/lib/supabase";
import { sampleDeck, type Deck, type SessionSummary } from "@/lib/model";
import { Brand, Empty, Modal, Notice } from "./ui";
import { SlideView } from "./slide-view";
import { Editor } from "./editor";
import { Login } from "./login";
import type { TastingSetupSummary, TastingSummary } from "@/lib/tasting";
import {
  eventDate,
  eventTypeLabels,
  hostedEvents,
  type EventLibrary,
} from "@/lib/events";
import { SetupCard, HostedEventRow } from "./events/library-cards";
import { eventTheme, eventThemeProps } from "@/lib/event-themes";
export function Studio() {
  const [create, setCreate] = useState(false);
  const [tastings, setTastings] = useState<TastingSetupSummary[]>([]);
  const [tastingRuns, setTastingRuns] = useState<TastingSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState("all"),
    [typeFilter, setTypeFilter] = useState("all"),
    [dateFrom, setDateFrom] = useState(""),
    [dateTo, setDateTo] = useState("");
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
        setUser(
          (
            (typeof data.user.user_metadata?.name === "string" &&
              data.user.user_metadata.name.trim()) ||
            data.user.email?.split("@")[0] ||
            "Host"
          ).slice(0, 60),
        );
        const r = await api<EventLibrary>("library");
        setDecks(r.decks);
        setEvents(r.sessions);
        setTastings(r.tastings || []);
        setTastingRuns(r.tastingRuns || []);
      } else setUser(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    const recoveryReturn = () => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      if (fragment.get("type") === "recovery" || fragment.has("error")) {
        window.location.replace(`/reset-password${window.location.hash}`);
        return true;
      }
      return false;
    };
    if (recoveryReturn()) return;
    window.addEventListener("hashchange", recoveryReturn);
    void load();
    return () => window.removeEventListener("hashchange", recoveryReturn);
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
  const hosted = hostedEvents({ sessions: events, tastingRuns });
  const shownHosted = hosted.filter(
    (e) =>
      (statusFilter === "all" || e.status === statusFilter) &&
      (typeFilter === "all" || e.type === typeFilter) &&
      (!dateFrom || eventDate(e.createdAt) >= dateFrom) &&
      (!dateTo || eventDate(e.createdAt) <= dateTo),
  );
  const shown = decks.filter((d) =>
    d.title.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <div className="studio">
      <aside className="sidebar">
        <Brand creator />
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
            Hosted events<span>{hosted.length}</span>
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
                ? confirm("Log out of your studio?") &&
                  void task(async () => {
                    await client().auth.signOut();
                    setUser(null);
                    setDecks([]);
                    setEvents([]);
                    setTastings([]);
                    setTastingRuns([]);
                  })
                : setLogin(true)
            }
          >
            <span className="avatar">{user ? user[0].toUpperCase() : "S"}</span>
            <span>
              <strong>{user ? `Hello, ${user}` : "Host workspace"}</strong>
              <small>{user ? "Signed in" : "Sign in to save & host"}</small>
            </span>
            {user ? <LogOut size={16} /> : <ArrowRight size={16} />}
          </button>
        </div>
      </aside>
      <main className="studio-main">
        {error && <Notice>{error}</Notice>}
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
            {!configured && (
              <Notice>
                Studio preview is ready. Add your Supabase environment variables
                to save decks and host online events.
              </Notice>
            )}
            <div className="deck-grid">
              {shown.map((d) => (
                <SetupCard
                  key={d.id}
                  title={d.title}
                  type="quiz"
                  date={d.updated_at}
                  disabled={busy}
                  onEdit={() => setSelected(d)}
                  cover={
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
                  }
                  edit={
                    <button
                      className="button secondary"
                      onClick={() => setSelected(d)}
                    >
                      Edit setup
                    </button>
                  }
                  onHost={() => {
                    setLaunch(d);
                    setEventName(d.title);
                  }}
                  onDuplicate={() =>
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
                  onDelete={() => {
                    if (
                      confirm(
                        `Delete setup “${d.title}”? Hosted events will remain available.`,
                      )
                    )
                      void task(async () => {
                        await api("archive_deck", { id: d.id });
                        await load();
                      });
                  }}
                />
              ))}
              {tastings
                .filter((t) =>
                  t.title.toLowerCase().includes(search.toLowerCase()),
                )
                .map((t) => (
                  <SetupCard
                    key={t.id}
                    title={t.title}
                    type={t.mode}
                    date={t.updated_at || t.created_at}
                    disabled={busy}
                    editHref={`/tastings/${t.id}/edit`}
                    cover={
                      <a
                        href={`/tastings/${t.id}/edit`}
                        className="tasting-deck-cover event-themed"
                        aria-label={`Edit ${t.title}`}
                        {...eventThemeProps(t.preview?.theme)}
                      >
                        <span className="eyebrow">
                          {eventTheme(t.preview?.theme).name} ·{" "}
                          {eventTypeLabels[t.mode]}
                        </span>
                        <div className="tasting-cover-coffees">
                          {t.preview?.coffees.map((coffee, index) => (
                            <span
                              key={index}
                              style={
                                coffee.color
                                  ? { borderTop: `5px solid ${coffee.color}` }
                                  : undefined
                              }
                              title={coffee.name}
                            >
                              {coffee.name}
                            </span>
                          ))}
                        </div>
                        <span className="tasting-cover-meta">
                          {t.preview?.total || "?"} coffees ·{" "}
                          {t.mode === "match"
                            ? "Blind matching"
                            : "Identify processing"}
                        </span>
                      </a>
                    }
                    edit={
                      <a
                        className="button secondary"
                        href={`/tastings/${t.id}/edit`}
                      >
                        Edit setup
                      </a>
                    }
                    onHost={() =>
                      void task(async () => {
                        const run = await api<{ id: string }>(
                          "tasting_setup_host",
                          { id: t.id },
                        );
                        location.href = `/tastings/${run.id}`;
                      })
                    }
                    onDuplicate={() =>
                      void task(async () => {
                        const copy = await api<{ id: string }>(
                          "tasting_setup_duplicate",
                          { id: t.id },
                        );
                        location.href = `/tastings/${copy.id}/edit`;
                      })
                    }
                    onDelete={() => {
                      if (
                        confirm(
                          `Delete setup “${t.title}”? Hosted events will remain available.`,
                        )
                      )
                        void task(async () => {
                          await api("tasting_setup_delete", { id: t.id });
                          await load();
                        });
                    }}
                  />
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
            <div className="event-filters">
              <label>
                Status
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  <option value="live">Live</option>
                  <option value="completed">Completed</option>
                </select>
              </label>
              <label>
                Event type
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="all">All types</option>
                  {Object.entries(eventTypeLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input
                  type="date"
                  value={dateFrom}
                  max={dateTo || undefined}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </label>
              <label>
                To
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </label>
              {(statusFilter !== "all" ||
                typeFilter !== "all" ||
                dateFrom ||
                dateTo) && (
                <button
                  className="text-button"
                  onClick={() => {
                    setStatusFilter("all");
                    setTypeFilter("all");
                    setDateFrom("");
                    setDateTo("");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
            {shownHosted.length ? (
              <div className="event-list">
                {shownHosted.map((event) => (
                  <HostedEventRow
                    key={`${event.type}:${event.id}`}
                    event={event}
                    disabled={busy}
                    onDelete={() => {
                      if (
                        confirm(
                          `Delete hosted event “${event.title}”? Its join, display and shared results links will stop working. The reusable setup will remain.`,
                        )
                      )
                        void task(async () => {
                          await api("delete_hosted_event", {
                            id: event.id,
                            type: event.type === "quiz" ? "quiz" : "tasting",
                          });
                          await load();
                        });
                    }}
                  />
                ))}
              </div>
            ) : (
              <Empty
                title={
                  hosted.length ? "No matching events" : "No hosted events yet"
                }
                body={
                  hosted.length
                    ? "Try a different filter or date range."
                    : "Choose Host on a setup to create a separate event."
                }
                action={
                  <button
                    className="button primary"
                    onClick={() => setTab("decks")}
                  >
                    Go to Events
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
                  "Create a results link after publication; names are hidden unless you include them. Export results for your records. Choose Host on the setup to run it again with fresh entries. Editing the setup never changes an existing hosted event.",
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
