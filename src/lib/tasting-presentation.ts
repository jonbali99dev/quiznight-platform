import type { PublicTastingConfig, TastingState } from "./tasting";
import {
  orderedSamples,
  rankedCoffees,
  presentationPage,
} from "./tasting-results";

export function tastingPresentation(config: PublicTastingConfig) {
  const p = config.presentation;
  return {
    favouriteLimit: p?.favouriteLimit ?? 3,
    standingsLimit: p?.standingsLimit ?? 15,
    individualReveals: p?.individualReveals ?? 3,
    manualReveal: p?.manualReveal ?? false,
    showDislikes: p?.showDislikes ?? config.negativeRatings !== false,
  };
}
/** Ties reveal together. Display limits are strict card/participant counts. */
export function revealProgress(
  state: TastingState,
  section = state.presentationSection || "join",
) {
  const settings = tastingPresentation(state.config);
  const paging = presentationPage(state, section);
  const perPage =
    state.config.presentation?.cardLayout === "paged"
      ? state.config.presentation.cardsPerPage || 6
      : undefined;
  const page = <T>(items: T[]) =>
    perPage
      ? items.slice(paging.page * perPage, (paging.page + 1) * perPage)
      : items;
  const coffees = page(orderedSamples(state.summary?.samples || []));
  const favourites = page(
    rankedCoffees(state.summary?.samples || []).slice(
      0,
      settings.favouriteLimit,
    ),
  );
  const standings = state.standings.slice(0, settings.standingsLimit);
  const ranks = [
    ...new Set(
      (section === "favourites" ? favourites : standings).map(
        (item) => item.rank,
      ),
    ),
  ]
    .filter((rank) => rank <= settings.individualReveals)
    .sort((a, b) => b - a);
  const steps =
    section === "coffees"
      ? coffees.length
      : ["favourites", "standings"].includes(section)
        ? ranks.length
        : 0;
  const step = settings.manualReveal
    ? Math.max(0, Math.min(steps, state.presentationStep || 0))
    : steps;
  const shownRanks = new Set(ranks.slice(0, step));
  const visible = new Set(
    section === "coffees"
      ? coffees.slice(0, step).map((s) => s.id)
      : section === "favourites"
        ? favourites
            .filter(
              (s) =>
                s.rank > settings.individualReveals || shownRanks.has(s.rank),
            )
            .map((s) => s.sample.id)
        : standings
            .filter(
              (s) =>
                s.rank > settings.individualReveals || shownRanks.has(s.rank),
            )
            .map((s) => s.id),
  );
  return { step, steps, visible, enabled: settings.manualReveal && steps > 0 };
}
