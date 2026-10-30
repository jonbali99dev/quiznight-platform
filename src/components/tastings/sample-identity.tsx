import type { PublicTastingConfig } from "@/lib/tasting";
import { sampleIcon } from "@/lib/sample-icons";
export function SampleIdentity({
  label,
  config,
  tileOnly = false,
}: {
  label: string;
  config?: Pick<
    PublicTastingConfig,
    "eventTheme" | "sampleIconSet" | "samples"
  >;
  tileOnly?: boolean;
}) {
  const icon = sampleIcon(label, config);
  const tile = icon ? (
    <img src={`/icons/halloween/${icon}.svg`} alt="" width={36} height={36} />
  ) : (
    label
  );
  return tileOnly ? (
    <>{tile}</>
  ) : (
    <>
      <span className="sample-identity-tile" aria-hidden="true">
        {tile}
      </span>
      Sample {label}
    </>
  );
}
