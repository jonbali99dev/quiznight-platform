import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";
import { geoNaturalEarth1, geoPath } from "d3-geo";
const atlas = JSON.parse(
  readFileSync("node_modules/world-atlas/countries-110m.json", "utf8"),
);
const countries = feature(atlas, atlas.objects.countries).features;
const projection = geoNaturalEarth1().fitSize([960, 500], { type: "Sphere" });
const path = geoPath(projection).digits(1);
writeFileSync(
  "src/lib/countries.json",
  JSON.stringify(
    countries
      .filter((c) => c.id)
      .map((c) => ({
        id: c.id.padStart(3, "0"),
        name: c.properties.name,
        path: path(c),
        bounds: path.bounds(c),
        centroid: path.centroid(c),
      })),
  ),
);
