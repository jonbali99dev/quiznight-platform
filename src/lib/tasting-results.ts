import type {
  PublicTastingConfig,
  TastingResults,
  TastingState,
} from "./tasting";
type Sample = TastingResults["samples"][number];
export const revealSections = ["coffees", "favourites", "standings"] as const;
export function presentationSections(config: PublicTastingConfig) {
  const setting = {
    join: "showJoin",
    progress: "showProgress",
    coffees: "showCoffees",
    favourites: "showFavourites",
    standings: "showStandings",
  } as const;
  return (["join", "progress", ...revealSections] as const).filter(
    (section) =>
      config.presentation?.[setting[section]] !== false &&
      (section !== "favourites" || config.ratings === true),
  );
}
function ordinal(label: string) {
  if (/^\d+$/.test(label)) return Number(label);
  if (/^[a-z]+$/i.test(label))
    return [...label.toUpperCase()].reduce(
      (n, c) => n * 26 + c.charCodeAt(0) - 64,
      0,
    );
  return null;
}
export function orderedSamples(samples: Sample[]) {
  return [...samples].sort((a, b) => {
    const x = ordinal(a.label),
      y = ordinal(b.label);
    return x !== null && y !== null
      ? x - y
      : a.label.localeCompare(b.label, undefined, {
          numeric: true,
          sensitivity: "base",
        });
  });
}
export function rankedCoffees(samples: Sample[]) {
  const sorted = [...samples].sort(
    (a, b) =>
      b.net - a.net ||
      a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
  return sorted.map((sample, i) => ({
    sample,
    rank: sorted.findIndex((s) => s.net === sample.net) + 1,
    index: i,
  }));
}
export function accuracyScale(samples: Sample[]) {
  const max = Math.max(1, ...samples.map((s) => s.total));
  const magnitude = 10 ** Math.floor(Math.log10(max / 4 || 1));
  const step =
    [1, 2, 5, 10]
      .map((n) => n * magnitude)
      .find((n) => n >= max / 4 && n >= 1) || 1;
  const ceiling = Math.ceil(max / step) * step;
  return {
    max: ceiling,
    ticks: Array.from(
      { length: Math.round(ceiling / step) + 1 },
      (_, i) => i * step,
    ),
  };
}

export function presentationPages(
  config: PublicTastingConfig,
  section: string,
  standingsCount: number,
) {
  if (section === "standings")
    return Math.max(1, Math.ceil(standingsCount / 10));
  return ["coffees", "favourites"].includes(section) &&
    config.presentation?.cardLayout === "paged"
    ? Math.max(
        1,
        Math.ceil(
          config.samples.length / (config.presentation.cardsPerPage || 6),
        ),
      )
    : 1;
}
export function presentationPage(
  state: Pick<
    TastingState,
    "config" | "presentationSection" | "presentationPage" | "standings"
  >,
  section = state.presentationSection || "join",
) {
  const pages = presentationPages(
    state.config,
    section,
    state.standings.length,
  );
  return {
    page: Math.max(0, Math.min(pages - 1, state.presentationPage || 0)),
    pages,
  };
}
