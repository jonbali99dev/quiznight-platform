"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Folder,
  Layers,
  LogOut,
  Plus,
  Radio,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { api, client, configured } from "@/lib/supabase";
import { sampleDeck, type Deck, type SessionSummary } from "@/lib/model";
import { Brand, Empty, Modal, Notice } from "./ui";
import { SlideView } from "./slide-view";
import { Editor } from "./editor";
import { Login } from "./login";
export function Studio() {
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
        const r = await api<{ decks: Deck[]; sessions: SessionSummary[] }>(
          "library",
        );
        setDecks(r.decks);
        setEvents(r.sessions);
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
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav>
          <button
            className={tab === "decks" ? "active" : ""}
            onClick={() => setTab("decks")}
          >
            <Layers size={19} />
            My decks<span>{decks.length}</span>
          </button>
          <button
            className={tab === "events" ? "active" : ""}
            onClick={() => setTab("events")}
          >
            <Radio size={19} />
            Quiz nights<span>{events.length}</span>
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
          <div className="community-note">
            <Sparkles size={22} />
            <strong>
              A little competition.
              <br />A lot of community.
            </strong>
            <p>Made for the people around the table.</p>
          </div>
          <a href="/join" className="participant-link">
            <Users size={18} />
            Join a quiz night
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
        <header className="topbar">
          <span>
            <span className="status-dot" /> BUILT FOR GOOD NIGHTS
          </span>
          <div>
            <span className="badge">SLURPSUP COMMUNITY</span>
            <button
              className="icon-button"
              onClick={() => setTab("guide")}
              aria-label="Host settings"
            >
              <Settings2 size={19} />
            </button>
          </div>
        </header>
        {tab === "decks" ? (
          <>
            <div className="page-heading">
              <div>
                <span className="eyebrow">MAKE SOMETHING MEMORABLE</span>
                <h1>
                  Your next great
                  <br />
                  quiz night starts here<span className="purple">.</span>
                </h1>
                <p>
                  Make a deck. Gather your people. Let the good questions roll.
                </p>
              </div>
              <button className="button primary" onClick={newDeck}>
                <Plus size={19} />
                Create a deck
              </button>
            </div>
            <section className="welcome-banner">
              <div>
                <span className="eyebrow">MORE THAN A SLIDESHOW</span>
                <h2>
                  Questions with a little
                  <br />
                  extra buzz.
                </h2>
                <p>
                  Slides, live answers and friendly competition.
                  <br />
                  All in one place, all your way.
                </p>
                <button onClick={newDeck} className="text-button">
                  Build your first night
                  <ArrowRight size={18} />
                </button>
              </div>
              <div className="banner-art" aria-hidden="true">
                <div className="mini-card mini-question">
                  <span>ROUND 01</span>
                  <strong>Trust your taste.</strong>
                  <div>
                    <b>A</b>Washed
                  </div>
                  <div className="selected">
                    <b>B</b>Natural
                    <Check size={15} />
                  </div>
                  <div>
                    <b>C</b>Honey
                  </div>
                </div>
                <div className="mini-card mini-score">
                  <span>THE STANDINGS</span>
                  <strong>☕ The Bean Team</strong>
                  <b>
                    2,850 <small>pts</small>
                  </b>
                  <div className="mini-bar" />
                </div>
                <span className="art-star">✳</span>
              </div>
            </section>
            <div className="section-heading">
              <h2>
                My decks <span className="count">{decks.length}</span>
              </h2>
              <label className="search">
                <Search size={17} />
                <input
                  placeholder="Find a deck…"
                  aria-label="Find a deck"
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
                    <SlideView slide={d.slides[0]} compact />
                  </button>
                  <div className="deck-info">
                    <div>
                      <span className="eyebrow">YOUR DECK</span>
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
                        Host night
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
              <button className="new-deck-card" onClick={newDeck}>
                <span>
                  <Plus size={28} />
                </span>
                <strong>
                  {decks.length
                    ? "Room for another good night"
                    : "Your first night starts here"}
                </strong>
                <p>
                  Create a deck from our coffee-night starter.
                  <br />
                  Make every slide your own.
                </p>
                <b>
                  Create a deck
                  <ArrowRight size={16} />
                </b>
              </button>
            </div>
          </>
        ) : tab === "events" ? (
          <>
            <div className="page-heading">
              <div>
                <span className="eyebrow">BRING PEOPLE TOGETHER</span>
                <h1>
                  Your quiz nights<span className="purple">.</span>
                </h1>
                <p>Pick up where you left off, or look back at a good night.</p>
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
                title="The next night is yours."
                body="Save a deck, then choose Host night to create your first event."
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
                <span className="eyebrow">
                  A LITTLE PREPARATION GOES A LONG WAY
                </span>
                <h1>
                  Make it a good night<span className="purple">.</span>
                </h1>
              </div>
            </div>
            <div className="guide-grid">
              {[
                [
                  "01",
                  "Build your deck",
                  "Mix presentation slides, rounds, timed questions, coffee reveals, preference votes and leaderboards. Drag slides to change the order.",
                ],
                [
                  "02",
                  "Gather your people",
                  "Host a team or solo night. Share the QR code or six-character event code. Teams enter their name and player roster on one phone.",
                ],
                [
                  "03",
                  "You set the pace",
                  "Preview the question, then start the answering window. Correct answers earn 1,000 to 500 points over 30 seconds. Close, reveal, then move on.",
                ],
                [
                  "04",
                  "Give the room a moment",
                  "Leaderboard slides reveal standings when you choose. Favourite-coffee votes stay separate from the competition. Pause between questions and enjoy the company.",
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
              Before your first event: create the host account in Supabase,
              enable anonymous sign-ins for competitors, and rehearse on venue
              Wi-Fi. A question cancelled by the host is voided and may be
              restarted.
            </Notice>
          </>
        )}
        <footer className="studio-footer">
          <span>GOOD COFFEE. GOOD PEOPLE. GOOD QUESTIONS.</span>
          <span>
            Made for the SlurpsUp community <span className="purple">↗</span>
          </span>
        </footer>
      </main>
      {login && (
        <Modal title="Host sign in" onClose={() => setLogin(false)}>
          {loginForm}
        </Modal>
      )}
      {launch && (
        <Modal
          title="Let’s make a night of it."
          onClose={() => setLaunch(null)}
        >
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
