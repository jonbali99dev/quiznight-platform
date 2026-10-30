"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { TastingConfig } from "@/lib/tasting";
import { coffeeCountries } from "@/lib/tasting-questions";
import { eventTheme, eventThemeProps } from "@/lib/event-themes";
import { Modal } from "../ui";
import { SampleIdentity } from "./sample-identity";

export function TastingPrintCards({
  config,
  title,
}: {
  config: TastingConfig;
  title: string;
}) {
  const [open, setOpen] = useState(false),
    [kind, setKind] = useState("labels"),
    [size, setSize] = useState(90),
    [accent, setAccent] = useState(true);
  const sheet = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<string[]>([]);
  const themeId = accent ? config.eventTheme || "standard" : "standard";
  const theme = eventTheme(themeId);
  const identityConfig = {
    ...config,
    eventTheme: themeId,
    sampleIconSet:
      config.sampleIconSet ??
      (config.eventTheme === "halloween" ? "halloween" : "none"),
  } as TastingConfig;
  useEffect(() => {
    if (!open || !sheet.current) return;
    const node = sheet.current;
    let active = true;
    const measure = () => {
      if (!active) return;
      setOverflow(
        Array.from(node.querySelectorAll<HTMLElement>(".tasting-print-card"))
          .filter((card) => card.scrollHeight > card.clientHeight + 1)
          .map((card) => card.dataset.sample || ""),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    void document.fonts.ready.then(measure);
    measure();
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [open, kind, size, accent, config, title]);
  return (
    <>
      <button
        type="button"
        className="button secondary"
        onClick={() => setOpen(true)}
      >
        Print sample cards
      </button>
      {open && (
        <Modal title="Print sample cards" onClose={() => setOpen(false)}>
          <div className="print-card-controls stack">
            <div className="attribute-row">
              <label>
                Card contents
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="labels">Blind sample labels</option>
                  <option value="reveals">Coffee reveal cards</option>
                </select>
              </label>
              <label>
                Width (mm)
                <input
                  type="number"
                  min={75}
                  max={135}
                  value={size}
                  onChange={(e) =>
                    setSize(Math.max(75, Math.min(135, Number(e.target.value))))
                  }
                />
              </label>
            </div>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={accent}
                onChange={(e) => setAccent(e.target.checked)}
              />
              Use event theme
            </label>
            <p className="small muted">
              Fixed 3:4 portrait cards · {size} × {Math.round((size * 4) / 3)}{" "}
              mm. Print at 100% scale. Enable background graphics for themed
              cards. Keep reveal cards separate from blind labels.
            </p>
            {overflow.length > 0 && (
              <p role="alert">
                Too much text on sample {overflow.join(", ")}. Shorten its
                details before printing; text will not be cut off automatically.
              </p>
            )}
            <button
              className="button primary"
              disabled={overflow.length > 0}
              onClick={() => window.print()}
            >
              Print / save PDF
            </button>
          </div>
          <div
            className="tasting-print-sheet"
            ref={sheet}
            aria-label="Printable sample cards"
            {...eventThemeProps(themeId)}
            style={
              {
                "--print-width": `${size}mm`,
                ...Object.fromEntries(
                  Object.entries(theme.tokens).map(([key, value]) => [
                    `--${key}`,
                    value,
                  ]),
                ),
                "--print-height": `${(size * 4) / 3}mm`,
                "--print-unit": `${size / 90}mm`,
                "--print-accent": accent ? theme.palette[0] : "#333333",
                "--event-heading-font": theme.headingFont || "Lato",
                "--sample-icon-filter": theme.dark
                  ? "brightness(0) invert(1)"
                  : "none",
              } as CSSProperties
            }
          >
            {config.samples.map((sample) => {
              const coffee = config.coffees.find(
                (c) => c.id === sample.coffeeId,
              );
              if (!coffee) return null;
              return (
                <article
                  className={`tasting-print-card ${kind}`}
                  key={sample.id}
                  data-sample={sample.label}
                >
                  <header className="print-card-heading">
                    <h2 aria-label={`Sample ${sample.label}`}>
                      <SampleIdentity
                        label={sample.label}
                        config={identityConfig}
                        tileOnly
                      />
                    </h2>
                    {kind === "reveals" && (
                      <h3>{coffee.roaster || "Coffee reveal"}</h3>
                    )}
                  </header>
                  {kind === "reveals" && (
                    <div>
                      <dl>
                        {Object.entries({
                          Producer: coffee.name,
                          Origin: [
                            coffee.origin,
                            coffeeCountries.find(
                              (country) => country.id === coffee.country,
                            )?.name || coffee.country,
                          ]
                            .filter(Boolean)
                            .join(" · "),
                          Process:
                            coffee.processingDescription || coffee.process,
                          Varietal: coffee.varietal,
                          Altitude: `${coffee.altitude.toLocaleString()} m`,
                          "Tasting notes": coffee.notes,
                        })
                          .filter(([, value]) => value)
                          .map(([label, value]) => (
                            <div key={label}>
                              <dt>{label}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                      </dl>
                    </div>
                  )}
                  <small>{title}</small>
                </article>
              );
            })}
          </div>
        </Modal>
      )}
    </>
  );
}
