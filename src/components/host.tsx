"use client";
import { EventSharing } from "./event-sharing";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Download,
  ExternalLink,
  Play,
  Square,
  Trophy,
  Users,
  XCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { api } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { SlideView } from "./slide-view";
import { isFreshLeaderboardReveal } from "@/lib/chart-style";
import { Brand, Countdown, Modal, Notice } from "./ui";
import { TeamRoster } from "./team-roster";
import { TieBreakControls } from "./special-rounds";
import { ResultsMarker, ResponseCounter } from "./live-progress";
import { TeamAvatar } from "./team-avatar";
import type { Standing } from "@/lib/model";
function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function csvCell(v: unknown) {
  const text = String(v);
  return (
    '"' +
    (/^[=+\-@\t\r]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
}
export function Host({ id }: { id: string }) {
  const {
    state,
    error: connectionError,
    connected,
    refresh,
  } = useSession(id, "host");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [origin, setOrigin] = useState(""),
    [adjust, setAdjust] = useState<Standing | null>(null),
    [points, setPoints] = useState(0),
    [reason, setReason] = useState(""),
    [copied, setCopied] = useState(false);
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  async function command(command: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    try {
      await api("host_action", { id, command, ...extra });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function exportResults() {
    try {
      const result = await api<{ standings: Standing[] }>("export", { id });
      download(
        "slurpsup-results.json",
        JSON.stringify(result, null, 2),
        "application/json",
      );
      const rows = [
        ["Rank", "Team / competitor", "Points"],
        ...result.standings.map((s) => [s.rank, s.name, s.score]),
      ];
      download(
        "slurpsup-standings.csv",
        rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
        "text/csv",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (!state)
    return (
      <main className="loading-page">
        <Brand />
        <h1>Opening your quiz night…</h1>
        {connectionError && (
          <Notice>
            {connectionError} <a href="/">Return to the studio to sign in.</a>
          </Notice>
        )}
      </main>
    );
  const s = state,
    slide = s.slide;
  const interactive = [
      "question",
      "map",
      "preference",
      "form",
      "pour-submit",
      "pour-vote",
    ].includes(slide.kind),
    finished = s.status === "finished";
  const nextIndex =
    s.roundSlides.length > 1
      ? Math.max(
          ...s.roundSlides.map(
            (q) => s.slides?.findIndex((x) => x.id === q.id) ?? s.index,
          ),
        ) + 1
      : s.index + 1;
  return (
    <div className="host-page">
      <header className="host-header">
        <Brand />
        <div>
          <span className={`connection ${connected ? "online" : ""}`}>
            {connected ? "Connected" : "Reconnecting"}
          </span>
          <a href="/" className="button secondary">
            <ArrowLeft size={16} />
            Studio
          </a>
          <button
            className="button secondary"
            onClick={() => void exportResults()}
          >
            <Download size={16} />
            Results
          </button>
          <a
            className="button secondary"
            href={`/controller/${id}`}
            target="_blank"
            rel="noreferrer"
          >
            Phone controller
          </a>
          {s.displayToken && (
            <a
              className="button primary"
              href={`/display/${id}?token=${s.displayToken}`}
              target="_blank"
              rel="noreferrer"
            >
              Venue screen
              <ExternalLink size={16} />
            </a>
          )}
        </div>
      </header>
      <div className="host-title">
        <div>
          <h1>{s.title}</h1>
        </div>
        <span className="badge">
          {s.mode === "team" ? "TEAM NIGHT" : "SOLO COMPETITION"} ·{" "}
          {s.status.toUpperCase()}
        </span>
      </div>
      {(error || connectionError) && (
        <Notice>{error || connectionError}</Notice>
      )}
      <div className="host-layout">
        <main data-motion={s.settings?.motion}>
          <div className="canvas-heading">
            <span>
              SLIDE {s.index + 1} / {s.slideCount}
            </span>
            <span className="badge">{s.phase.toUpperCase()}</span>
          </div>
          <SlideView
            key={`${slide.id}:${slide.kind === "leaderboard" || finished ? s.revealAt || "" : ""}`}
            slide={slide}
            settings={s.settings}
            choicesVisible={!["ready", "countdown"].includes(s.phase)}
            code={s.code}
            joinUrl={`${origin}/join?code=${s.code}`}
            standings={
              s.phase === "revealed" ? s.publishedStandings || s.standings : []
            }
            revealed={s.phase === "revealed"}
            animateStandings={
              s.phase === "revealed" &&
              isFreshLeaderboardReveal(s.revealAt, s.serverTime)
            }
            resultsVisible={["revealing", "revealed"].includes(s.phase)}
            round={s.round}
            results={s.results}
            responseCounter={
              s.phase === "answering" ? (
                <ResponseCounter state={s} />
              ) : undefined
            }
          />
          <ResultsMarker state={s} />
          <div className="host-controls">
            <button
              className="button secondary"
              disabled={
                busy ||
                s.index === 0 ||
                ["answering", "countdown", "celebrating", "revealing"].includes(
                  s.phase,
                ) ||
                finished
              }
              onClick={() => void command("goto", { index: s.index - 1 })}
            >
              <ArrowLeft size={17} />
              Previous
            </button>
            <div>
              {s.status === "lobby" && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void command("goto", { index: s.index })}
                >
                  <Play size={17} />
                  Start presentation
                </button>
              )}
              {interactive && !finished && (
                <>
                  {["answering", "countdown"].includes(s.phase) ? (
                    <>
                      <Countdown
                        deadline={
                          s.phase === "countdown" ? s.openedAt : s.deadline
                        }
                        serverTime={s.serverTime}
                      />
                      <button
                        className="button dark"
                        disabled={busy}
                        onClick={() => void command("close")}
                      >
                        <Square size={15} />
                        Close answers
                      </button>
                    </>
                  ) : (
                    <button
                      className="button primary"
                      disabled={
                        busy ||
                        Boolean(s.attempt) ||
                        Boolean(
                          s.round?.id &&
                          (slide.kind !== "pour-vote" ||
                            s.round.stage !== "submissions"),
                        )
                      }
                      onClick={() => void command("begin")}
                    >
                      <Play size={17} />
                      Play · {slide.duration}s
                    </button>
                  )}
                </>
              )}
              {!["answering", "countdown"].includes(s.phase) &&
                [
                  "question",
                  "map",
                  "leaderboard",
                  "form-reveal",
                  "round-results",
                  "pour-results",
                ].includes(slide.kind) &&
                !finished && (
                  <button
                    className="button lime"
                    disabled={
                      busy ||
                      s.phase === "revealed" ||
                      s.phase === "revealing" ||
                      s.phase === "celebrating" ||
                      (![
                        "leaderboard",
                        "form-reveal",
                        "round-results",
                        "pour-results",
                      ].includes(slide.kind) &&
                        !s.attempt)
                    }
                    onClick={() => void command("reveal")}
                  >
                    <Trophy size={17} />
                    {s.phase === "revealing"
                      ? "Revealing…"
                      : slide.kind === "leaderboard"
                        ? "Reveal standings"
                        : "Reveal results"}
                  </button>
                )}
            </div>
            <button
              className="button secondary"
              disabled={
                busy ||
                nextIndex >= s.slideCount ||
                ["answering", "countdown", "celebrating", "revealing"].includes(
                  s.phase,
                ) ||
                finished
              }
              onClick={() => void command("goto", { index: nextIndex })}
            >
              Next
              <ArrowRight size={17} />
            </button>
          </div>
          {s.attempt && !finished && (
            <button
              className="text-button danger"
              onClick={() => {
                if (
                  confirm(
                    "Cancel this attempt and remove its points? You can then restart it.",
                  )
                )
                  void command("void");
              }}
            >
              <XCircle size={15} />
              Cancel this attempt
            </button>
          )}
          <section className="host-notes">
            <span className="eyebrow">PRIVATE SPEAKER NOTES</span>
            <p>{s.slides?.[s.index]?.notes || "No notes"}</p>
          </section>
          <div className="host-slide-strip">
            {s.slides?.map((item, i) => (
              <button
                key={item.id}
                className={i === s.index ? "active" : ""}
                disabled={
                  [
                    "answering",
                    "countdown",
                    "celebrating",
                    "revealing",
                  ].includes(s.phase) || finished
                }
                onClick={() => void command("goto", { index: i })}
              >
                <span>{String(i + 1).padStart(2, "0")}</span>
                {item.title}
              </button>
            ))}
          </div>
        </main>
        <aside className="host-panel">
          <section className="join-card">
            <details>
              <summary>Scan for phone controller</summary>
              {origin && (
                <QRCodeSVG
                  value={`${origin}/controller/${id}`}
                  size={150}
                  marginSize={3}
                />
              )}
              <p className="small muted">Sign in with your host account.</p>
            </details>

            <h2>Join the night.</h2>
            <div className="join-code">{s.code}</div>
            {origin && (
              <div className="qr">
                <QRCodeSVG
                  value={`${origin}/join?code=${s.code}`}
                  size={150}
                  marginSize={3}
                />
              </div>
            )}
            <button
              className="button secondary wide"
              onClick={() =>
                void navigator.clipboard
                  .writeText(`${origin}/join?code=${s.code}`)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  })
                  .catch(() => setError("Copy the event code shown above."))
              }
            >
              <Copy size={15} />
              {copied ? "Link copied" : "Copy join link"}
            </button>
            <button
              className="text-button"
              disabled={busy || finished}
              onClick={() =>
                void command("registration", { open: !s.registrationOpen })
              }
            >
              {s.registrationOpen
                ? "Close registration"
                : "Reopen registration"}
            </button>
          </section>
          <section className="live-summary">
            <div>
              <Users size={18} />
              <strong>{s.entryCount}</strong>
              <span>{s.mode === "team" ? "teams" : "competitors"}</span>
            </div>
            <div>
              <ResponseCounter state={s} />
            </div>
            {s.roundSlides.length > 1 && (
              <p>
                Whole segment · {s.roundSlides.length} questions · fixed points
              </p>
            )}
          </section>
          {finished && <EventSharing id={id} type="quiz" />}
          <section className="host-standings">
            <div className="section-heading">
              <h3>Host standings</h3>
              <span className="badge">PRIVATE</span>
            </div>
            {s.standings.map((row) => (
              <button
                className="standing-row"
                key={row.id}
                onClick={() => {
                  setAdjust(row);
                  setPoints(0);
                  setReason("");
                }}
              >
                <span>{row.rank}</span>
                <strong>
                  <TeamAvatar avatar={row.avatar} role="host" />
                  {row.name}
                </strong>
                <b>{row.score.toLocaleString()}</b>
              </button>
            ))}
            {!s.standings.length && (
              <p className="muted">Your competitors will appear here.</p>
            )}
            <p className="small muted">
              Select a name to record a score adjustment. Audience standings
              update at the next reveal.
            </p>
          </section>
          <TeamRoster state={s} refresh={refresh} />
          <TieBreakControls state={s} command={command} busy={busy} />
          <button
            className="button dark wide"
            disabled={
              finished ||
              busy ||
              ["answering", "countdown", "celebrating", "revealing"].includes(
                s.phase,
              )
            }
            onClick={() => {
              if (confirm("Finish this night and publish final standings?"))
                void command("finish");
            }}
          >
            {finished ? "Night complete" : "Finish & reveal final scores"}
          </button>
        </aside>
      </div>
      {adjust && (
        <Modal title={`Adjust ${adjust.name}`} onClose={() => setAdjust(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void (async () => {
                setBusy(true);
                try {
                  await api("adjust", {
                    id,
                    entryId: adjust.id,
                    points,
                    reason,
                  });
                  setAdjust(null);
                  await refresh();
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <label>
              Points to add or subtract
              <input
                type="number"
                required
                min={-100000}
                max={100000}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
              />
            </label>
            <label>
              Reason
              <input
                required
                maxLength={300}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={busy}>
              Record adjustment
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
