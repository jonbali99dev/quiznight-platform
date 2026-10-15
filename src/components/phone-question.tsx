import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import type { PublicSlide, Standing } from "@/lib/model";
import { CountryMap, countryName } from "./country-map";
import { Media } from "./media";
import { TeamAvatar } from "./team-avatar";

export function PhoneQuestion({
  slide,
  children,
  mediaRole = "player",
  mapDisabled = true,
  onMapChoose,
}: {
  slide: PublicSlide;
  children?: ReactNode;
  mediaRole?: "host" | "player";
  mapDisabled?: boolean;
  onMapChoose?: (option: number) => void;
}) {
  return (
    <section className="phone-question">
      <span className="eyebrow">
        {slide.segment}
        {slide.kind === "preference" ? "Favourite vote" : ""}
      </span>
      {slide.showTitle !== false && <h1>{slide.title}</h1>}
      {slide.showBody !== false && slide.body && <p>{slide.body}</p>}
      {slide.image && (
        <Media image={slide.image} alt={slide.title} role={mediaRole} />
      )}
      {slide.kind === "map" && (
        <CountryMap
          countries={slide.mapCountries || []}
          disabled={mapDisabled}
          onChoose={onMapChoose}
        />
      )}
      {children}
    </section>
  );
}

export function PhoneWaiting() {
  return (
    <section className="phone-waiting">
      <CheckCircle2 size={40} />
      <h2>Answer received</h2>
      <p>Waiting for the host to reveal the result.</p>
    </section>
  );
}

export function PhoneStandings({ standings }: { standings: Standing[] }) {
  return standings.length ? (
    <ol className="phone-rankings">
      {standings.map((team) => (
        <li key={team.id} value={team.rank}>
          <TeamAvatar avatar={team.avatar} />
          <strong>{team.name}</strong>
          <span>{team.score.toLocaleString()} pts</span>
        </li>
      ))}
    </ol>
  ) : (
    <p>Waiting for standings.</p>
  );
}

export function PhoneOutcome({
  slide,
  points,
}: {
  slide: PublicSlide;
  points?: number;
}) {
  return (
    <section className="phone-outcome">
      <h2>
        {points === undefined
          ? "No answer received"
          : points > 0
            ? "Correct!"
            : "Incorrect"}
      </h2>
      {points !== undefined && (
        <strong>{points.toLocaleString()} points</strong>
      )}
      <h3>{slide.title}</h3>
      <p>
        {slide.correct
          ?.map((i) =>
            slide.kind === "map"
              ? countryName(slide.mapCountries?.[i] || "")
              : slide.options[i],
          )
          .join(" · ")}
      </p>
    </section>
  );
}
