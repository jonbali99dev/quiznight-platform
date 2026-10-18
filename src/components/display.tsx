"use client";
import { useEffect, useState } from "react";
import { newSlide } from "@/lib/model";
import { isFreshLeaderboardReveal } from "@/lib/chart-style";
import { ensurePlayer } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { SlideView } from "./slide-view";
import { Brand, Countdown, Notice } from "./ui";
import { ResultsMarker, ResponseCounter } from "./live-progress";
function Screen({ id, token }: { id: string; token: string }) {
  const { state, error, connected } = useSession(id, "display", token);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!state)
    return (
      <main className="loading-page">
        <Brand linked={false} />
        <h1>Getting the room ready…</h1>
        {error && <Notice>{error}</Notice>}
      </main>
    );
  const s = state;
  return (
    <main className="venue" data-motion={s.settings?.motion}>
      <div className="venue-bar">
        <Brand linked={false} />
        <div>
          <span>
            {s.entryCount} {s.mode === "team" ? "teams" : "competitors"}
          </span>
          <span className={`connection ${connected ? "online" : ""}`}>
            {connected ? "Live" : "Reconnecting"}
          </span>
          <button
            className="text-button"
            onClick={() =>
              void document
                .querySelector(".venue")
                ?.requestFullscreen()
                .catch(() => {})
            }
          >
            Full screen ↗
          </button>
        </div>
      </div>
      {error && <Notice>{error}</Notice>}
      <div
        className="slide-transition"
        key={s.status === "lobby" ? "lobby" : s.slide.id}
      >
        <SlideView
          key={`${s.slide.id}:${s.slide.kind === "leaderboard" || s.status === "finished" ? s.revealAt || "" : ""}`}
          role="display"
          settings={s.settings}
          slide={
            s.status === "lobby"
              ? {
                  ...newSlide("join"),
                  title: s.title,
                  segment: "",
                  body: "Join the game",
                }
              : s.status === "finished"
                ? { ...s.slide, kind: "leaderboard", title: "Final standings" }
                : s.slide
          }
          standings={s.phase === "revealed" ? s.standings : []}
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
          choicesVisible={!["ready", "countdown"].includes(s.phase)}
          code={s.code}
          joinUrl={`${origin}/join?code=${s.code}`}
          clock={
            s.phase === "countdown" ? (
              <Countdown deadline={s.openedAt} serverTime={s.serverTime} />
            ) : s.phase === "answering" ? (
              <Countdown deadline={s.deadline} serverTime={s.serverTime} />
            ) : undefined
          }
        />
        <ResultsMarker state={s} />
      </div>
      <footer className="venue-footer">
        <span>
          JOIN AT {origin.replace(/^https?:\/\//, "")}/join · <b>{s.code}</b>
        </span>
        {s.phase === "answering" ? (
          <>
            <Countdown deadline={s.deadline} serverTime={s.serverTime} />
          </>
        ) : (
          <span>{s.phase === "countdown" ? "Get ready" : ""}</span>
        )}
      </footer>
      {s.roundSlides.length > 1 && (
        <p className="round-delivery-note">
          Answer the full segment on your phone · {s.roundSlides.length}{" "}
          questions
        </p>
      )}
    </main>
  );
}
export function Display({ id }: { id: string }) {
  const [token, setToken] = useState(""),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token");
    if (!t) {
      setError("Open the venue screen from the host console.");
      return;
    }
    setToken(t);
    void ensurePlayer("display")
      .then(() => setReady(true))
      .catch((e) => setError((e as Error).message));
  }, []);
  return ready ? (
    <Screen id={id} token={token} />
  ) : (
    <main className="loading-page">
      <Brand linked={false} />
      {error ? <Notice>{error}</Notice> : <h1>Opening the venue screen…</h1>}
    </main>
  );
}
