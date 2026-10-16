"use client";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useTasting } from "@/lib/use-tasting";
import { Standings } from "./standings";
import { Brand, Notice } from "./ui";
import { TastingClock } from "./tasting-form";
export function TastingDisplay({ id }: { id: string }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(
    () => setToken(new URLSearchParams(location.search).get("token") || ""),
    [],
  );
  return token === null ? (
    <p>Opening display…</p>
  ) : (
    <Results id={id} token={token} />
  );
}
function Results({ id, token }: { id: string; token: string }) {
  const { state, error } = useTasting({ id, token }, "display"),
    [joinUrl, setJoinUrl] = useState("");
  useEffect(() => {
    if (state?.code) setJoinUrl(`${location.origin}/join?code=${state.code}`);
  }, [state?.code]);
  return (
    <main className="tasting-display">
      <header>
        <Brand />
        <button
          className="button secondary"
          onClick={() => {
            if (!document.fullscreenElement)
              void document.documentElement.requestFullscreen();
            else void document.exitFullscreen();
          }}
        >
          Fullscreen
        </button>
      </header>
      {error && <Notice>{error}</Notice>}
      {state && (
        <section>
          <h1>{state.title}</h1>
          {state.status === "revealed" ? (
            <>
              <Standings
                standings={state.standings}
                revealed
                palette={[
                  "#6357d7",
                  "#ee8e7b",
                  "#52978c",
                  "#9673ca",
                  "#d59c41",
                ]}
                role="display"
              />
              <p>Highest score wins · earliest submission breaks ties</p>
            </>
          ) : (
            <div className="tasting-display-lobby">
              <div>
                <h2>
                  {state.status === "closed"
                    ? "Results coming soon"
                    : "Join the tasting"}
                </h2>
                <strong className="tasting-code">{state.code}</strong>
                <p>
                  {state.submittedCount} submissions · {state.entryCount}{" "}
                  participants
                </p>
                {state.status === "open" && (
                  <TastingClock
                    deadline={state.deadline}
                    serverTime={state.serverTime}
                  />
                )}
              </div>
              {joinUrl && (
                <QRCodeSVG
                  value={joinUrl}
                  size={280}
                  title="Scan to join tasting"
                />
              )}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
