import type { PresentationSettings } from "./model";
import { eventTheme } from "./event-themes";

export const defaultChartColors = [
  "#6650d6",
  "#ed6978",
  "#229e92",
  "#dfab3a",
  "#477ac8",
] as const;

// Older decks have no palette; malformed stored values also use the defaults.
export function chartPalette(settings?: PresentationSettings): string[] {
  return eventTheme(settings?.eventTheme).palette.map((fallback, i) => {
    const colour = settings?.chartColors?.[i];
    return typeof colour === "string" && /^#[0-9a-f]{6}$/i.test(colour)
      ? colour
      : fallback;
  });
}

export function isFreshLeaderboardReveal(
  revealAt: string | null | undefined,
  serverTime: string,
): boolean {
  if (!revealAt) return true; // Older session snapshots have no publication time.
  const elapsed = Date.parse(serverTime) - Date.parse(revealAt);
  return elapsed >= 0 && elapsed < 6000;
}
