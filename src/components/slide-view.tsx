"use client";
import type { CSSProperties } from "react";
import { QRCodeSVG } from "qrcode.react";
import type { PresentationSettings, PublicSlide, Standing } from "@/lib/model";
import { Media } from "./media";
import { CountryMap, countryName } from "./country-map";
import { AnswerBars } from "./answer-bars";
import { chartPalette } from "@/lib/chart-style";
export function SlideView({
  slide,
  settings,
  standings = [],
  revealed = false,
  resultsVisible = revealed,
  results = [],
  compact = false,
  role = "host",
  choicesVisible = true,
  code,
  joinUrl,
  clock,
}: {
  slide: PublicSlide;
  settings?: PresentationSettings;
  standings?: Standing[];
  revealed?: boolean;
  resultsVisible?: boolean;
  results?: { option: number; total: number }[];
  compact?: boolean;
  role?: "host" | "player" | "display";
  choicesVisible?: boolean;
  code?: string;
  joinUrl?: string;
  clock?: React.ReactNode;
}) {
  const theme =
    slide.theme === "dark"
      ? { background: "#20201e", textColor: "#ffffff", accentColor: "#d6ff73" }
      : slide.theme === "violet"
        ? {
            background: "#b5a0f7",
            textColor: "#20201e",
            accentColor: "#d6ff73",
          }
        : {
            background: "#f6f3ea",
            textColor: "#20201e",
            accentColor: "#b5a0f7",
          };
  const appearance = {
    ...theme,
    ...(slide.inheritBackground !== false ? settings : {}),
    ...(slide.inheritBackground === false
      ? {
          background: slide.background || theme.background,
          backgroundImage: slide.backgroundImage,
        }
      : {}),
    ...(slide.textColor ? { textColor: slide.textColor } : {}),
    ...(slide.accentColor ? { accentColor: slide.accentColor } : {}),
  };
  const backgroundImage =
    slide.imageLayout === "background"
      ? slide.image
      : appearance.backgroundImage;
  const imageLayout = slide.imageLayout || "large";
  const showImage = slide.image && imageLayout !== "background";
  const style = {
    background: appearance.background,
    color: appearance.textColor,
    "--accent": appearance.accentColor,
    "--title-size": slide.titleSize || 44,
    "--body-size": slide.bodySize || 20,
    "--slide-padding": slide.padding || 40,
    "--image-fit":
      slide.imageFit || (imageLayout === "fullscreen" ? "cover" : "contain"),
    textAlign: slide.align || "left",
    fontFamily:
      (slide.font || settings?.font) === "serif"
        ? "Georgia, serif"
        : '"DM Sans", Arial, sans-serif',
  } as CSSProperties;
  const max = Math.max(1, ...results.map((r) => r.total));
  const maxScore = Math.max(1, ...standings.map((standing) => standing.score));
  const palette = chartPalette(settings);
  const fullMap = slide.kind === "map";
  return (
    <div
      className={`slide-frame ${compact ? "compact" : ""}`}
      data-motion={settings?.motion || "system"}
    >
      <article
        className={`slide-canvas theme-${slide.theme} kind-${slide.kind} image-${imageLayout}`}
        style={style}
      >
        {backgroundImage && (
          <Media
            image={backgroundImage}
            alt=""
            role={role}
            className="slide-background"
          />
        )}
        {fullMap && (
          <div className="map-stage">
            <CountryMap
              markers
              countries={choicesVisible ? slide.mapCountries || [] : []}
              correct={revealed ? slide.correct : undefined}
            />
          </div>
        )}
        {slide.showLabels !== false && (
          <div className="slide-top">
            <span>{slide.brand ?? settings?.brand ?? ""}</span>
            <span>{slide.segment}</span>
          </div>
        )}
        {clock && slide.showTimer !== false && (
          <div className="slide-clock">{clock}</div>
        )}
        <div className="slide-layout">
          <div className="slide-content">
            {slide.showTitle !== false && <h1>{slide.title}</h1>}
            {slide.showBody !== false && slide.body && (
              <p className="slide-body">{slide.body}</p>
            )}
            {slide.kind === "question" &&
              choicesVisible &&
              (resultsVisible ? (
                <AnswerBars
                  slide={slide}
                  palette={palette}
                  results={results}
                  revealed={revealed}
                />
              ) : (
                <>
                  <div className="slide-options">
                    {slide.options.map((o, i) => (
                      <div
                        key={i}
                        className={`slide-option ${revealed && slide.correct?.includes(i) ? "correct" : ""}`}
                      >
                        <b>{String.fromCharCode(65 + i)}</b>
                        <span>{o}</span>
                        {revealed && results.length > 0 && (
                          <small>
                            {results.find((r) => r.option === i)?.total || 0}
                          </small>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ))}
            {fullMap && resultsVisible && !revealed && (
              <div className="map-distribution">
                <AnswerBars
                  slide={slide}
                  palette={palette}
                  results={results}
                  revealed={revealed}
                />
              </div>
            )}
            {fullMap && revealed && (
              <div className="map-labels">
                {slide.mapCountries?.map((id, i) => (
                  <span
                    key={id}
                    className={slide.correct?.includes(i) ? "correct" : ""}
                  >
                    <b>{String.fromCharCode(65 + i)}</b>
                    {countryName(id)}
                  </span>
                ))}
              </div>
            )}
            {slide.kind === "preference" && (
              <div className="preference-results">
                {slide.options.map((o, i) => {
                  const total = results.find((r) => r.option === i)?.total || 0;
                  return (
                    <div
                      key={i}
                      style={
                        {
                          "--chart-color": palette[i % palette.length],
                        } as CSSProperties
                      }
                    >
                      <span>{o}</span>
                      <b>{total}</b>
                      <div
                        className="bar"
                        style={{
                          width: `${Math.max(0, (total / max) * 100)}%`,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
            {slide.kind === "leaderboard" && (
              <div
                className={`standings ${revealed ? "ranking-reveal" : ""}`}
                key={revealed ? "revealed" : "hidden"}
              >
                {standings.slice(0, 10).map((s, i) => (
                  <div
                    key={s.id}
                    className={s.rank === 1 ? "winner" : ""}
                    style={
                      {
                        "--rank-delay": `${Math.min(i, 5) * 120}ms`,
                        "--chart-color": palette[i % palette.length],
                      } as CSSProperties
                    }
                  >
                    <div className="score-bar-track" aria-hidden="true">
                      <div
                        className="score-bar-fill"
                        style={{
                          width: `${(Math.max(0, s.score) / maxScore) * 100}%`,
                        }}
                      />
                    </div>
                    <span className="rank">{s.rank}</span>
                    <strong>{s.name}</strong>
                    <b>
                      {s.score.toLocaleString()}
                      <small> pts</small>
                    </b>
                  </div>
                ))}
              </div>
            )}
            {slide.kind === "join" && (
              <div className="slide-join">
                {joinUrl && (
                  <div className="join-qr">
                    <QRCodeSVG value={joinUrl} size={180} marginSize={3} />
                  </div>
                )}
                <strong>{code || "ABC123"}</strong>
                <p>
                  {joinUrl?.replace(/^https?:\/\//, "").split("?")[0] ||
                    "Scan to join"}
                </p>
              </div>
            )}
          </div>
          {showImage && !fullMap && (
            <div className="slide-picture">
              <Media image={slide.image} alt={slide.title} role={role} />
            </div>
          )}
        </div>
        {slide.showLabels !== false && slide.footer && (
          <div className="slide-bottom">{slide.footer}</div>
        )}
      </article>
    </div>
  );
}
