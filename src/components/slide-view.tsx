"use client";
import type { CSSProperties } from "react";
import { QRCodeSVG } from "qrcode.react";
import type {
  PresentationSettings,
  PublicSlide,
  Standing,
  RoundState,
} from "@/lib/model";
import { RoundVenue } from "./special-rounds";
import { Media } from "./media";
import { CountryMap, countryName } from "./country-map";
import { AnswerBars } from "./answer-bars";
import { chartPalette } from "@/lib/chart-style";
import { Standings } from "./standings";
import { eventTheme, eventThemeProps } from "@/lib/event-themes";
export function SlideView({
  slide,
  settings,
  standings = [],
  revealed = false,
  animateStandings = revealed,
  resultsVisible = revealed,
  results = [],
  compact = false,
  role = "host",
  choicesVisible = true,
  code,
  joinUrl,
  clock,
  responseCounter,
  round,
}: {
  slide: PublicSlide;
  settings?: PresentationSettings;
  standings?: Standing[];
  revealed?: boolean;
  animateStandings?: boolean;
  resultsVisible?: boolean;
  results?: { option: number; total: number }[];
  compact?: boolean;
  role?: "host" | "player" | "display";
  choicesVisible?: boolean;
  code?: string;
  joinUrl?: string;
  clock?: React.ReactNode;
  responseCounter?: React.ReactNode;
  round?: RoundState | null;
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
  const preset = eventTheme(settings?.eventTheme);
  const themed = eventThemeProps(settings?.eventTheme);
  const appearance = {
    ...theme,
    ...(themed["data-event-theme"] !== "standard"
      ? {
          background: preset.tokens.paper,
          textColor: preset.tokens.ink,
          accentColor: preset.tokens.violet,
        }
      : {}),
    ...(slide.inheritBackground !== false ? settings : {}),
    ...(slide.inheritBackground === false
      ? {
          background: slide.background || theme.background,
          backgroundImage: slide.backgroundImage,
          textColor: theme.textColor,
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
    ...themed.style,
    backgroundColor: appearance.background,
    color: appearance.textColor,
    "--accent": appearance.accentColor,
    "--canvas-background": appearance.background,
    "--title-size": slide.titleSize || (slide.kind === "question" ? 36 : 44),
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
  const palette = chartPalette(settings);
  const fullMap = slide.kind === "map";
  return (
    <div
      className={`slide-frame ${compact ? "compact" : ""}`}
      data-motion={settings?.motion || "system"}
    >
      <article
        data-event-theme={themed["data-event-theme"]}
        className={`event-themed slide-canvas theme-${slide.theme} kind-${slide.kind} image-${imageLayout} ${settings?.logos?.length ? "has-sponsors" : ""}`}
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
            {[
              "form",
              "form-reveal",
              "round-results",
              "pour-submit",
              "pour-vote",
              "pour-results",
            ].includes(slide.kind) && (
              <RoundVenue
                slide={slide}
                round={round}
                settings={settings}
                role={role}
                revealed={revealed}
              />
            )}
            {slide.kind === "question" && choicesVisible && (
              <AnswerBars
                slide={slide}
                palette={palette}
                results={results}
                revealed={revealed}
                countsVisible={resultsVisible}
              />
            )}
            {fullMap && choicesVisible && (
              <div className="map-tallies" aria-label="Map answer tally">
                {slide.mapCountries?.map((id, i) => (
                  <span
                    key={id}
                    className={slide.correct?.includes(i) ? "correct" : ""}
                  >
                    <b>{String.fromCharCode(65 + i)}</b>
                    <strong>
                      {resultsVisible
                        ? results.find((r) => r.option === i)?.total || 0
                        : "—"}
                    </strong>
                    {revealed && (
                      <span>
                        {countryName(id)}{" "}
                        {slide.correct?.includes(i) ? "✓" : "×"}
                      </span>
                    )}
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
              <Standings
                key={revealed ? "revealed" : "hidden"}
                standings={standings}
                revealed={revealed}
                animate={animateStandings}
                palette={palette}
                motion={settings?.motion}
                role={role}
              />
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
        {responseCounter && (
          <div className="slide-response-count">{responseCounter}</div>
        )}
        {(["left", "right"] as const).map((position) => (
          <div key={position} className={`slide-sponsors sponsors-${position}`}>
            {settings?.logos
              ?.filter((logo) => logo.position === position)
              .slice(0, 4)
              .map((logo) => (
                <div
                  key={logo.id}
                  className={`sponsor-logo sponsor-${logo.shape}`}
                >
                  <Media image={logo.image} alt={logo.name} role={role} />
                </div>
              ))}
          </div>
        ))}
      </article>
    </div>
  );
}
