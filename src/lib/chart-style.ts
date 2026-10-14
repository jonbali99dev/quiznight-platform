import type { PresentationSettings } from "./model";

export const defaultChartColors = [
  "#8d7dde",
  "#f2b35b",
  "#58b5ab",
  "#ee8296",
  "#6ea5dc",
] as const;

// Older decks have no palette; malformed stored values also use the defaults.
export function chartPalette(settings?: PresentationSettings): string[] {
  return defaultChartColors.map((fallback, i) => {
    const colour = settings?.chartColors?.[i];
    return typeof colour === "string" && /^#[0-9a-f]{6}$/i.test(colour)
      ? colour
      : fallback;
  });
}
