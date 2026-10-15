"use client";
import { useEffect, useState } from "react";
import { api, client } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { SlideView } from "./slide-view";
import { isFreshLeaderboardReveal } from "@/lib/chart-style";
import { Login } from "./login";
import { Brand, Countdown, Notice } from "./ui";
import { TeamRoster } from "./team-roster";
import { TieBreakControls } from "./special-rounds";
import { ResultsMarker, ResponseCounter } from "./live-progress";
function Controls({ id }: { id: string }) {
  const { state: s, error, connected, refresh } = useSession(id, "host");
  const [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  async function command(command: string, extra: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setFailure("");
    try {
      await api("host_action", { id, command, ...extra });
      await refresh();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!s)
    return (
      <main className="controller-page">
        <h1>Phone controller</h1>
        <Notice>{error || "Connecting…"}</Notice>
        <a href="/">Studio</a>
      </main>
    );
  const running = ["answering", "countdown"].includes(s.phase),
    transitioning = running || ["celebrating", "revealing"].includes(s.phase),
    finished = s.status === "finished",
    interactive = [
      "question",
      "map",
      "preference",
      "form",
      "pour-submit",
      "pour-vote",
    ].includes(s.slide.kind);
  const next =
    s.roundSlides.length > 1
      ? Math.max(
          ...s.roundSlides.map(
            (q) => s.slides?.findIndex((x) => x.id === q.id) ?? s.index,
          ),
        ) + 1
      : s.index + 1;
  return (
    <main className="controller-page" data-motion={s.settings?.motion}>
      <header>
        <Brand />
        <span>{connected ? "Connected" : "Reconnecting"}</span>
      </header>
      <h1>{s.title}</h1>
      <p>
        Slide {s.index + 1} / {s.slideCount} · {s.entryCount} joined ·{" "}
        {s.answeredCount} answered
      </p>
      {(error || failure) && <Notice>{error || failure}</Notice>}
      <ResponseCounter state={s} />
      <ResultsMarker state={s} />
      <SlideView
        key={`${s.slide.id}:${s.slide.kind === "leaderboard" || s.status === "finished" ? s.revealAt || "" : ""}`}
        slide={s.slide}
        settings={s.settings}
        choicesVisible={!["ready", "countdown"].includes(s.phase)}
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
          s.phase === "answering" ? <ResponseCounter state={s} /> : undefined
        }
      />
      {running && (
        <Countdown
          deadline={s.phase === "countdown" ? s.openedAt : s.deadline}
          serverTime={s.serverTime}
        />
      )}
      <TeamRoster state={s} refresh={refresh} />
      <TieBreakControls state={s} command={command} busy={busy} />
      <div className="controller-actions">
        {s.status === "lobby" && (
          <button
            className="button primary"
            disabled={busy}
            onClick={() => void command("goto", { index: s.index })}
          >
            Start presentation
          </button>
        )}
        {interactive && !finished && (
          <button
            className="button primary"
            disabled={
              busy ||
              (!running &&
                (Boolean(s.attempt) ||
                  Boolean(
                    s.round?.id &&
                    (s.slide.kind !== "pour-vote" ||
                      s.round.stage !== "submissions"),
                  )))
            }
            onClick={() => void command(running ? "close" : "begin")}
          >
            {running ? "Close answers" : "Play"}
          </button>
        )}
        {[
          "question",
          "map",
          "leaderboard",
          "form-reveal",
          "round-results",
          "pour-results",
        ].includes(s.slide.kind) && (
          <button
            className="button lime"
            disabled={
              busy ||
              running ||
              finished ||
              s.phase === "revealed" ||
              s.phase === "revealing" ||
              s.phase === "celebrating" ||
              (![
                "leaderboard",
                "form-reveal",
                "round-results",
                "pour-results",
              ].includes(s.slide.kind) &&
                !s.attempt)
            }
            onClick={() => void command("reveal")}
          >
            {s.phase === "revealing"
              ? "Revealing…"
              : s.slide.kind === "leaderboard"
                ? "Reveal standings"
                : "Reveal results"}
          </button>
        )}
        <button
          className="button secondary"
          disabled={busy || transitioning || finished || s.index === 0}
          onClick={() => void command("goto", { index: s.index - 1 })}
        >
          Previous
        </button>
        <button
          className="button secondary"
          disabled={busy || transitioning || finished || next >= s.slideCount}
          onClick={() => void command("goto", { index: next })}
        >
          Next
        </button>
      </div>
      {s.slides?.[s.index]?.notes && (
        <section>
          <h3>Speaker notes</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{s.slides[s.index].notes}</p>
        </section>
      )}
      <button
        className="button secondary"
        disabled={busy || finished}
        onClick={() =>
          void command("registration", { open: !s.registrationOpen })
        }
      >
        {s.registrationOpen ? "Close registration" : "Open registration"}
      </button>
      {s.attempt && !finished && (
        <button
          className="text-button danger"
          disabled={busy}
          onClick={() => {
            if (confirm("Cancel this attempt and remove its points?"))
              void command("void");
          }}
        >
          Cancel attempt
        </button>
      )}
      <button
        className="button dark wide"
        disabled={busy || transitioning || finished}
        onClick={() => {
          if (confirm("Finish this night and publish final standings?"))
            void command("finish");
        }}
      >
        {finished ? "Night complete" : "Finish & reveal final scores"}
      </button>
      <p>
        <a href={`/host/${id}`}>Full host console</a>
      </p>
    </main>
  );
}
export function Controller({ id }: { id: string }) {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    void client()
      .auth.getUser()
      .then(({ data }) =>
        setSignedIn(Boolean(data.user && !data.user.is_anonymous)),
      );
  }, []);
  return signedIn ? (
    <Controls id={id} />
  ) : (
    <main className="controller-page">
      <h1>Phone controller</h1>
      {signedIn === false ? (
        <Login onSuccess={async () => setSignedIn(true)} />
      ) : (
        <p>Connecting…</p>
      )}
    </main>
  );
}
