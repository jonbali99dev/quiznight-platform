import type { CSSProperties } from "react";
import { z } from "zod";
import presets from "../themes/presets.json" with { type: "json" };
export const eventThemeIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
export type EventTheme = {
  name: string;
  dark: boolean;
  headingFont?: string;
  tokens: Record<string, string>;
  palette: string[];
  decorations: { image: string; position: string; size: string }[];
};
export const eventThemes: Record<string, EventTheme> = presets;
export function eventTheme(id?: string): EventTheme {
  return id && Object.hasOwn(eventThemes, id)
    ? eventThemes[id]
    : eventThemes.standard;
}
export function eventThemeProps(id?: string): {
  "data-event-theme": string;
  style?: CSSProperties;
} {
  const key = id && Object.hasOwn(eventThemes, id) ? id : "standard";
  if (key === "standard") return { "data-event-theme": key };
  const theme = eventThemes[key];
  return {
    "data-event-theme": key,
    style: {
      ...Object.fromEntries(
        Object.entries(theme.tokens).map(([key, value]) => [`--${key}`, value]),
      ),
      colorScheme: theme.dark ? "dark" : "light",
      "--sample-icon-filter": theme.dark ? "brightness(0) invert(1)" : "none",
      "--event-heading-font": theme.headingFont || "Lato",
      "--event-answer-decoration": theme.decorations.length
        ? `url("${theme.decorations[0].image}")`
        : "none",
      "--event-decoration-images":
        theme.decorations.map((d) => `url("${d.image}")`).join(",") || "none",
      "--event-decoration-positions": theme.decorations
        .map((d) => d.position)
        .join(","),
      "--event-decoration-sizes": theme.decorations
        .map((d) => d.size)
        .join(","),
    } as CSSProperties,
  };
}
