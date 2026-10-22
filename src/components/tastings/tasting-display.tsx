"use client";
import { eventTheme, eventThemeProps } from "@/lib/event-themes";
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { presentationPage } from "@/lib/tasting-results";
import { useTasting } from "@/lib/use-tasting";
import { Standings } from "../standings";
import { Brand, Notice } from "../ui";
import { TastingResultsView, submissionDuration } from "./tasting-results";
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
  const sections = (
    ["join", "progress", "coffees", "favourites", "standings"] as const
  ).filter(
    (section) =>
      state &&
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
      ] !== false &&
      (section !== "favourites" || state?.config.ratings === true) &&
      (!["coffees", "favourites", "standings"].includes(section) ||
        state?.status === "revealed"),
  );
  const requested = state?.presentationSection || "join";
  const section: string =
    sections.find((section) => section === requested) || sections[0] || "none";
  const paging = state
    ? presentationPage(state, section)
    : { page: 0, pages: 1 };
  return (
    <main
      className="tasting-display event-themed"
      {...eventThemeProps(state?.config.eventTheme)}
    >
      <button
        className="button secondary tasting-fullscreen"
        onClick={() => {
          if (!document.fullscreenElement)
            void document.documentElement.requestFullscreen();
          else void document.exitFullscreen();
        }}
      >
        Fullscreen
      </button>
      {error && <Notice>{error}</Notice>}
      {state && (
        <section className="tasting-stage" aria-label="Tasting presentation">
          <header className="tasting-stage-header">
            <h1>{state.title}</h1>
            <Brand linked={false} />
          </header>
          <div className="tasting-stage-body" key={`${section}:${paging.page}`}>
            {section === "none" ? (
              <p>Enable a presentation section in setup.</p>
            ) : state.status === "revealed" &&
              ["coffees", "favourites", "standings"].includes(section) ? (
              <>
                {section === "standings" ? (
                  <div className="slide-frame tasting-standings-frame">
                    <Standings
                      standings={state.standings.slice(
                        paging.page * 10,
                        (paging.page + 1) * 10,
                      )}
                      revealed
                      palette={eventTheme(state.config.eventTheme).palette}
                      role="display"
                      times={Object.fromEntries(
                        state.standings.map((s) => [
                          s.id,
                          submissionDuration(s.elapsedMs),
                        ]),
                      )}
                    />
                  </div>
                ) : (
                  state.summary && (
                    <TastingResultsView
                      summary={state.summary}
                      compact
                      page={paging.page}
                      pageSize={
                        state.config.presentation?.cardLayout === "paged"
                          ? state.config.presentation.cardsPerPage || 6
                          : undefined
                      }
                      section={
                        section === "favourites" ? "favourites" : "coffees"
                      }
                    />
                  )
                )}
              </>
            ) : (
              <div className="tasting-display-lobby">
                <div>
                  {section === "join" && state.config.presentation?.intro && (
                    <p>{state.config.presentation.intro}</p>
                  )}
                  <h2>
                    {section === "progress"
                      ? "Tasting progress"
                      : state.status === "closed"
                        ? "Results coming soon"
                        : "Join the tasting"}
                  </h2>
                  {section === "join" && (
                    <p>Highest score wins · earliest submission breaks ties</p>
                  )}
                  {section === "join" && (
                    <strong className="tasting-code">{state.code}</strong>
                  )}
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
                {section === "join" && joinUrl && (
                  <QRCodeSVG
                    value={joinUrl}
                    size={280}
                    title="Scan to join tasting"
                  />
                )}
              </div>
            )}
          </div>
          <footer className="tasting-stage-footer">
            <span>{state.config.presentation?.footer}</span>
            {section === "standings" && (
              <span>Highest score wins · earliest submission breaks ties</span>
            )}
            {paging.pages > 1 && (
              <span>
                Page {paging.page + 1} / {paging.pages}
              </span>
            )}
          </footer>
        </section>
      )}
    </main>
  );
}
