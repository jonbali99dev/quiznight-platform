import type { PublicTastingConfig } from "./tasting";
export const halloweenIcons = [
  "pumpkin-scary",
  "ghost",
  "bat",
  "spider",
  "skull",
  "bone",
  "candle",
  "coffin",
  "moon-stars",
  "cat",
  "flask",
  "wand",
  "crystal-ball",
  "mushroom",
  "alien",
  "comet",
  "flame",
  "bolt",
  "eye",
  "mask",
  "feather",
  "grave",
  "pentagram",
  "brain",
  "bug",
  "paw",
  "candy",
  "ghost-2",
  "sword",
  "ufo",
] as const;
export function sampleIcon(
  label: string,
  config?: Pick<
    PublicTastingConfig,
    "eventTheme" | "sampleIconSet" | "samples"
  >,
) {
  if (
    !config ||
    (config.sampleIconSet ??
      (config.eventTheme === "halloween" ? "halloween" : "none")) !==
      "halloween"
  )
    return null;
  const index = config.samples.findIndex((s) => s.label === label);
  return index >= 0 ? halloweenIcons[index % halloweenIcons.length] : null;
}
