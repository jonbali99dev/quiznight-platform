"use client";
import data from "@/lib/countries.json";
export const countries = data
  .map(({ id, name }) => ({ id, name }))
  .sort((a, b) => a.name.localeCompare(b.name));
const names = new Map(countries.map((country) => [country.id, country.name]));
export function countryName(id: string) {
  return names.get(id) || id;
}
export function CountryMap({
  countries: ids,
  onChoose,
  disabled = true,
  correct,
  markers = false,
}: {
  countries: string[];
  onChoose?: (i: number) => void;
  disabled?: boolean;
  correct?: number[];
  markers?: boolean;
}) {
  const selected = data.filter((c) => ids.includes(c.id));
  const bounds = selected.flatMap((c) => c.bounds),
    minX = Math.min(...bounds.map((p) => p[0])),
    maxX = Math.max(...bounds.map((p) => p[0])),
    minY = Math.min(...bounds.map((p) => p[1])),
    maxY = Math.max(...bounds.map((p) => p[1]));
  const pad = 20,
    width = Math.max(100, maxX - minX + pad * 2),
    height = Math.max(60, maxY - minY + pad * 2);
  const view = selected.length
    ? `${minX - pad} ${minY - pad} ${width} ${height}`
    : "0 0 960 500";
  return (
    <svg
      className={`country-map ${markers ? "map-markers" : ""}`}
      viewBox={view}
      aria-label="Country choices map"
      role="group"
    >
      {data.map((c) => {
        const i = ids.indexOf(c.id);
        return (
          <path
            key={c.id}
            d={c.path}
            className={`${i >= 0 && !markers ? "candidate" : ""} ${correct?.includes(i) ? "correct" : ""}`}
            vectorEffect="non-scaling-stroke"
            role={i >= 0 && onChoose ? "button" : undefined}
            aria-label={
              i >= 0 ? `Option ${String.fromCharCode(65 + i)}` : undefined
            }
            aria-disabled={disabled}
            tabIndex={i >= 0 && !disabled && onChoose ? 0 : undefined}
            onClick={() => {
              if (!disabled && i >= 0) onChoose?.(i);
            }}
            onKeyDown={(e) => {
              if (!disabled && i >= 0 && ["Enter", " "].includes(e.key)) {
                e.preventDefault();
                onChoose?.(i);
              }
            }}
          />
        );
      })}
      {selected.map((c) => {
        const i = ids.indexOf(c.id);
        return (
          <g key={c.id}>
            {markers && (
              <circle
                className="map-dot"
                cx={c.centroid[0]}
                cy={c.centroid[1]}
                r={Math.max(3, width / 65)}
              />
            )}
            <text
              x={c.centroid[0]}
              y={c.centroid[1]}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontSize: Math.max(4, width / (markers ? 70 : 45)) }}
              pointerEvents="none"
            >
              {String.fromCharCode(65 + i)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
