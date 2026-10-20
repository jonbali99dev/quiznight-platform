import type { TastingResults } from "./tasting";
type Sample = TastingResults["samples"][number];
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
