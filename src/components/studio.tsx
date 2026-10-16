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
            className={tab === "tastings" ? "active" : ""}
            onClick={() => setTab("tastings")}
          >
            <Coffee size={19} />
            Tastings<span>{tastings.length}</span>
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
                <h1>Studio</h1>
                <p>Create and manage your presentations.</p>
              </div>
              <button className="button primary" onClick={newDeck}>
                <Plus size={19} />
                Create a deck
              </button>
            </div>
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
                <strong>New deck</strong>
                <p>Start with an editable coffee quiz.</p>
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
        ) : tab === "tastings" ? (
          <>
            <div className="page-heading">
              <div>
                <h1>Tastings</h1>
                <p>Phone-first cuppings, with or without a shared screen.</p>
              </div>
              <a className="button primary" href="/tastings/new">
                <Plus size={19} />
                Create a tasting
              </a>
            </div>
            {error && <Notice>{error}</Notice>}
            <div className="event-list">
              {tastings.map((t) => (
                <a key={t.id} className="event-row" href={`/tastings/${t.id}`}>
                  <span className="event-icon">
                    <Coffee />
                  </span>
                  <div>
                    <h3>{t.title}</h3>
                    <p>
                      {t.mode === "match"
                        ? "Match the coffees"
                        : "Identify processing"}{" "}
                      · {new Date(t.created_at).toLocaleDateString("en-AU")}
                    </p>
                  </div>
                  <span className="badge">{t.status}</span>
                  <strong>{t.code}</strong>
                  <ArrowRight />
                </a>
              ))}
            </div>
            {!tastings.length && (
              <Empty
                title="Set up a cupping"
                body="Choose processing identification or blind coffee matching. Participants join with their name and email."
                action={
                  <a className="button primary" href="/tastings/new">
                    Create a tasting
                  </a>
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
                <h1>Host guide</h1>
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
                  "Press Play for a 3-second countdown. Choices then appear and the answering timer starts. Close answers and reveal scored quiz results before moving on.",
                ],
                [
                  "04",
                  "Give the room a moment",
                  "Leaderboard slides reveal standings when you choose. Favourite-coffee totals update live and stay separate from competition scores.",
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
      </main>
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
