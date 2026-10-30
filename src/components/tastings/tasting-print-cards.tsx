"use client";
import { useState, type CSSProperties } from "react";
import type { TastingConfig } from "@/lib/tasting";
import { coffeeCountries, fermentationLabels } from "@/lib/tasting-questions";
import { eventTheme } from "@/lib/event-themes";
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
    [size, setSize] = useState(85),
    [height, setHeight] = useState(75),
    [accent, setAccent] = useState(true);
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
                  min={45}
                  max={180}
                  value={size}
                  onChange={(e) =>
                    setSize(Math.max(45, Math.min(180, Number(e.target.value))))
                  }
                />
              </label>
              <label>
                Minimum height (mm)
                <input
                  type="number"
                  min={40}
                  max={250}
                  value={height}
                  onChange={(e) =>
                    setHeight(
                      Math.max(40, Math.min(250, Number(e.target.value))),
                    )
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
              Use event accent colour
            </label>
            <p className="small muted">
              Print at 100% scale. Reveal cards include entered coffee details;
              keep these separate from blind labels.
            </p>
            <button className="button primary" onClick={() => window.print()}>
              Print / save PDF
            </button>
          </div>
          <div
            className="tasting-print-sheet"
            aria-label="Printable sample cards"
            style={
              {
                "--print-width": `${size}mm`,
                "--print-height": `${height}mm`,
                "--print-accent": accent
                  ? eventTheme(config.eventTheme).palette[0]
                  : "#333333",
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
                >
                  <h2>
                    <SampleIdentity label={sample.label} config={config} />
                  </h2>
                  {kind === "reveals" && (
                    <div>
                      <h3>{coffee.roaster}</h3>
                      <h4>{coffee.name}</h4>
                      <dl>
                        {Object.entries({
                          Origin: coffee.origin,
                          Country:
                            coffeeCountries.find(
                              (country) => country.id === coffee.country,
                            )?.name || coffee.country,
                          Continent: coffee.continent,
                          Processing:
                            coffee.processingDescription || coffee.process,
                          Fermentation: fermentationLabels[coffee.fermentation],
                          Varietal: coffee.varietal,
                          Altitude: `${coffee.altitude.toLocaleString()} m`,
                          Decaf:
                            coffee.decaf === undefined
                              ? ""
                              : coffee.decaf
                                ? "Yes"
                                : "No",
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
