"use client";
import { presentationPage } from "@/lib/tasting-results";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Download, ExternalLink, Play } from "lucide-react";
import { api, client } from "@/lib/supabase";
import { useTasting } from "@/lib/use-tasting";
import type { TastingState, TastingStanding } from "@/lib/tasting";
import { Brand, Modal, Notice } from "../ui";
import { EventSharing } from "../event-sharing";
import { Login } from "../login";
import { TastingClock } from "./tasting-form";
import { TastingStandings, TastingResultsView } from "./tasting-results";
function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${(/^[=+\-@\t\r]/.test(text) ? "'" : "") + text.replaceAll('"', '""')}"`;
}
function Dashboard({ id }: { id: string }) {
  const { state, error, refresh } = useTasting({ id }, "host"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [joinUrl, setJoinUrl] = useState(""),
    [recovery, setRecovery] = useState<{ name: string; url: string } | null>(
      null,
    );
  useEffect(() => {
    if (!state?.code) return;
    const url = `${location.origin}/join?code=${state.code}`;
    setJoinUrl(url);
  }, [state?.code]);
  async function task(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      await refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function command(command: string) {
    await task(async () => {
      await api("tasting_action", { id, command });
    });
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Link copied.");
    } catch {
      setMessage(text);
    }
  }
  async function exportCsv() {
    await task(async () => {
      const data = await api<{
        entries: NonNullable<TastingState["hostEntries"]>;
        standings: TastingStanding[];
      }>("tasting_export", { id });
      const rows = [
        ["Name", "Email", "Rank", "Points", "Submitted at (UTC)"],
        ...data.entries.map((e) => [
          e.name,
          e.email,
          data.standings.find((s) => s.id === e.id)?.rank ?? "",
          e.score ?? "",
          e.submittedAt ?? "",
        ]),
      ];
      const url = URL.createObjectURL(
        new Blob([rows.map((row) => row.map(csvCell).join(",")).join("\r\n")], {
          type: "text/csv;charset=utf-8",
        }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = "tasting-results.csv";
      a.click();
      URL.revokeObjectURL(url);
    });
  }
  return (
    <main className="tasting-host">
      <header className="tasting-toolbar">
        <a className="button secondary" href="/">
          Studio
        </a>
        <h1>{state?.title || "Tasting"}</h1>
        {state?.setupId && (
          <a
            className="button secondary"
            href={`/tastings/${state.setupId}/edit`}
          >
            Edit setup
          </a>
        )}
        <button
          className="button secondary"
          disabled={busy || !state?.owner}
          onClick={() =>
            void task(async () => {
              if (!state?.setupId)
                throw Error("This event has no reusable setup.");
              const result = await api<{ id: string }>(
                "tasting_setup_duplicate",
                { id: state.setupId },
              );
              location.href = `/tastings/${result.id}/edit`;
            })
          }
        >
          <Copy size={16} />
          Duplicate
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {state?.owner && (
        <div className="tasting-host-grid">
          <section className="tasting-panel tasting-host-controls">
            <div className="section-heading">
              <h2>
                {state.status === "draft"
                  ? "Ready to start"
                  : state.status === "open"
                    ? "Tasting open"
                    : state.status === "closed"
                      ? "Submissions closed"
                      : "Results published"}
              </h2>
              {state.status === "open" && (
                <TastingClock
                  deadline={state.deadline}
                  serverTime={state.serverTime}
                />
              )}
            </div>
            <p>
              {state.submittedCount} submitted · {state.entryCount} registered
            </p>
            <p className="small muted">
              {state.status === "draft"
                ? "Participants can register now. Start when the table is ready."
                : state.status === "open"
                  ? "Participants work at their own pace. Fixed points; final submission time breaks ties."
                  : state.status === "closed"
                    ? "Answers are locked. Publish when you’re ready to announce the winners."
                    : "Participants can see the correct matches and standings."}
            </p>
            <div
              className="presentation-section-controls"
              aria-label="Presentation sections"
            >
              {(
                [
                  "join",
                  "progress",
                  "coffees",
                  "favourites",
                  "standings",
                ] as const
              )
                .filter(
                  (section) =>
                    (section !== "favourites" ||
                      state.config.ratings === true) &&
                    state.config.presentation?.[
                      (
                        {
                          join: "showJoin",
                          progress: "showProgress",
                          coffees: "showCoffees",
                          favourites: "showFavourites",
                          standings: "showStandings",
                        } as const
                      )[section]
                    ] !== false,
                )
                .map((section) => (
                  <button
                    key={section}
                    className="button secondary"
                    aria-pressed={
                      (state.presentationSection || "join") === section
                    }
                    disabled={
                      busy ||
                      (["coffees", "favourites", "standings"].includes(
                        section,
                      ) &&
                        state.status !== "revealed")
                    }
                    onClick={() =>
                      void task(async () => {
                        await api("tasting_present", { id, section });
                      })
                    }
                  >
                    {section[0].toUpperCase() + section.slice(1)}
                  </button>
                ))}
            </div>
            {presentationPage(state).pages > 1 && (
              <div className="row" aria-label="Presentation pages">
                <button
                  className="button secondary"
                  disabled={busy || presentationPage(state).page === 0}
                  onClick={() =>
                    void task(async () => {
                      await api("tasting_present", {
                        id,
                        section: state.presentationSection || "join",
                        page: presentationPage(state).page - 1,
                      });
                    })
                  }
                >
                  Previous page
                </button>
                <span>
                  Page {presentationPage(state).page + 1} /{" "}
                  {presentationPage(state).pages}
                </span>
                <button
                  className="button secondary"
                  disabled={
                    busy ||
                    presentationPage(state).page >=
                      presentationPage(state).pages - 1
                  }
                  onClick={() =>
                    void task(async () => {
                      await api("tasting_present", {
                        id,
                        section: state.presentationSection || "join",
                        page: presentationPage(state).page + 1,
                      });
                    })
                  }
                >
                  Next page
                </button>
              </div>
            )}
            <div className="tasting-host-actions">
              {state.status === "draft" && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void command("start")}
                >
                  <Play size={18} />
                  Start {state.config.durationMinutes}-minute window
                </button>
              )}
              {state.status === "open" && (
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Close submissions now? Unsubmitted drafts will not be scored.",
                      )
                    )
                      void command("close");
                  }}
                >
                  Close submissions
                </button>
              )}
              {state.status === "closed" && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => void command("reveal")}
                >
                  Publish results
                </button>
              )}
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => void exportCsv()}
              >
                <Download size={16} />
                Export results
              </button>
              {state.displayToken && (
                <a
                  className="button secondary"
                  href={`/tastings/${id}/display?token=${state.displayToken}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={16} />
                  Results display
                </a>
              )}
            </div>
          </section>
          <section className="tasting-panel tasting-share">
            <h2>Join the tasting</h2>
            <strong className="tasting-code">{state.code}</strong>
            {joinUrl && (
              <QRCodeSVG
                value={joinUrl}
                size={180}
                title="Scan to join tasting"
              />
            )}
            <a href={joinUrl}>{joinUrl}</a>
            <button
              className="button secondary"
              onClick={() => void copy(joinUrl)}
            >
              <Copy size={16} />
              Copy join link
            </button>
          </section>
          <section className="tasting-panel">
            <h2>Standings</h2>
            <p className="small muted">
              {state.status === "revealed"
                ? "Published to participants."
                : "Private to you until you publish results."}{" "}
              Ranked by points, then earliest final submission.
            </p>
            {state.standings.length ? (
              <TastingStandings standings={state.standings} />
            ) : (
              <p>No submissions yet.</p>
            )}
          </section>
          {state.summary && (
            <section className="tasting-panel">
              <h2>Coffee results</h2>
              <TastingResultsView summary={state.summary} />
            </section>
          )}
          {state.status === "revealed" && (
            <EventSharing
              id={id}
              type="tasting"
              token={state.shareToken}
              initialNames={state.shareNames}
              onChange={refresh}
            />
          )}
          <section className="tasting-panel">
            <h2>Participants</h2>
            <div className="tasting-attendees">
              {state.hostEntries?.map((entry) => (
                <article key={entry.id}>
                  <div>
                    <b>{entry.name}</b>
                    <span>{entry.email}</span>
                    <small>
                      {entry.submittedAt ? "Submitted" : "Not submitted"}
                    </small>
                  </div>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() =>
                      void task(async () => {
                        const result = await api<{ token: string }>(
                          "tasting_action",
                          { id, command: "recover_entry", entryId: entry.id },
                        );
                        setRecovery({
                          name: entry.name,
                          url: `${location.origin}/join?code=${state.code}&recover=${result.token}`,
                        });
                      })
                    }
                  >
                    Recover device
                  </button>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
      {recovery && (
        <Modal
          title={`Recover ${recovery.name}`}
          onClose={() => setRecovery(null)}
        >
          <div className="stack">
            <p>
              Give this link only to this participant. It expires in 10 minutes
              and transfers their registration and submitted answers to the new
              device. Private notes and unsubmitted guesses stay on the original
              device.
            </p>
            <input readOnly aria-label="Recovery link" value={recovery.url} />
            <button
              className="button primary"
              onClick={() => void copy(recovery.url)}
            >
              Copy recovery link
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
export function TastingHost({ id }: { id: string }) {
  const [signedIn, setSignedIn] = useState(false),
    [ready, setReady] = useState(false);
  useEffect(() => {
    void client()
      .auth.getUser()
      .then(({ data }) => {
        setSignedIn(Boolean(data.user && !data.user.is_anonymous));
        setReady(true);
      })
      .catch(() => setReady(true));
  }, []);
  return !ready ? (
    <main className="tasting-page">Loading…</main>
  ) : signedIn ? (
    <Dashboard id={id} />
  ) : (
    <main className="tasting-page">
      <Brand />
      <section className="tasting-panel">
        <h1>Host sign in</h1>
        <Login onSuccess={async () => setSignedIn(true)} />
      </section>
    </main>
  );
}
