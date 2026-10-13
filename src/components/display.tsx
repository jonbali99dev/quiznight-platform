"use client";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { ensurePlayer } from "@/lib/supabase";
import { useSession } from "@/lib/use-session";
import { SlideView } from "./slide-view";
import { Brand, Countdown, Notice } from "./ui";
function Screen({ id, token }: { id: string; token: string }) {
  const { state, error, connected } = useSession(id, "display", token);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  if (!state)
    return (
      <main className="loading-page">
        <Brand />
        <h1>Getting the room ready…</h1>
        {error && <Notice>{error}</Notice>}
      </main>
    );
  const s = state;
  return (
    <main className="venue">
      <div className="venue-bar">
        <Brand />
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
              void document.documentElement.requestFullscreen().catch(() => {})
            }
          >
            Full screen ↗
          </button>
        </div>
      </div>
      {error && <Notice>{error}</Notice>}
      {s.status === "lobby" ? (
        <section className="venue-lobby">
          <span className="eyebrow">THE NEXT GOOD NIGHT STARTS HERE</span>
          <h1>{s.title}</h1>
          <p>
            One phone per {s.mode === "team" ? "team" : "competitor"}. Join in
            and back yourself.
          </p>
          <div className="venue-join">
            <div>
              <span>JOIN THE NIGHT</span>
              <strong>{s.code}</strong>
              <p>{origin.replace(/^https?:\/\//, "")}/join</p>
            </div>
            {origin && (
              <QRCodeSVG
                value={`${origin}/join?code=${s.code}`}
                size={210}
                marginSize={4}
              />
            )}
          </div>
        </section>
      ) : (
        <SlideView
          role="display"
          slide={
            s.status === "finished"
              ? {
                  ...s.slide,
                  kind: "leaderboard",
                  title: "What a night. Final standings.",
                }
              : s.slide
          }
          standings={s.phase === "revealed" ? s.standings : []}
          revealed={s.phase === "revealed"}
          results={s.results}
        />
      )}
      <footer className="venue-footer">
        <span>
          JOIN AT {origin.replace(/^https?:\/\//, "")}/join · <b>{s.code}</b>
        </span>
        {s.phase === "answering" ? (
          <>
            <span>
              {s.answeredCount}/{s.entryCount} answered
            </span>
            <Countdown deadline={s.deadline} serverTime={s.serverTime} />
          </>
        ) : (
          <span>
            {s.status === "finished"
              ? "THANKS FOR BEING PART OF IT."
              : "COFFEE, COMMUNITY & A LITTLE COMPETITION."}
          </span>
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
      <Brand />
      {error ? <Notice>{error}</Notice> : <h1>Opening the venue screen…</h1>}
    </main>
  );
}
