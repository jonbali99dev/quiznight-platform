import type { TastingConfig } from "@/lib/tasting";

export function PartnerLogos({
  logos,
}: {
  logos?: NonNullable<TastingConfig["presentation"]>["partnerLogos"];
}) {
  if (!logos?.length) return null;
  return (
    <div className="partner-logos" aria-label="Event hosts and sponsors">
      {logos.map((logo, index) =>
        logo.name && /^https:\/\//i.test(logo.url) ? (
          <img
            key={`${index}-${logo.url}`}
            src={logo.url}
            alt={logo.name}
            title={logo.name}
            referrerPolicy="no-referrer"
          />
        ) : null,
      )}
    </div>
  );
}
