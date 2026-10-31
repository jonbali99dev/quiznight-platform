"use client";
import { characters, characterIds } from "@/lib/team-characters";
import { Media } from "./media";
import { halloweenIcons } from "@/lib/sample-icons";
export const teamAvatars = [
  ...characterIds,
  ...Array.from(
    { length: 24 },
    (_, i) => `face-${String(i + 1).padStart(2, "0")}`,
  ),
];
export function TeamAvatar({
  avatar,
  name = "",
  role = "player",
}: {
  avatar?: string;
  name?: string;
  role?: "host" | "player" | "display";
}) {
  if (avatar && /^halloween-(0[1-9]|[12][0-9]|30)$/.test(avatar))
    return (
      <span className="team-avatar halloween-avatar">
        <img
          src={`/icons/halloween/${halloweenIcons[Number(avatar.slice(-2)) - 1]}.svg`}
          alt={name ? `${name} avatar` : ""}
          width={40}
          height={40}
        />
      </span>
    );
  if (avatar?.startsWith("team-media:"))
    return (
      <Media
        image={avatar}
        alt={name ? `${name} avatar` : ""}
        role={role}
        className="team-avatar team-photo"
      />
    );
  const character = characters.find(([id]) => avatar === `character-${id}`);
  if (character || !avatar || !teamAvatars.includes(avatar))
    return (
      <span
        className="team-avatar character-avatar"
        role="img"
        aria-label={name || character?.[2] || "Coffee"}
      >
        {character?.[1] || "☕"}
      </span>
    );
  return (
    <img
      className="team-avatar"
      src={`/avatars/${avatar}.svg`}
      alt={name ? `${name} avatar` : ""}
      width={40}
      height={40}
    />
  );
}
export function AvatarPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="avatar-picker">
      <legend>Choose your character</legend>
      <div>
        {characters.map(([id, , name]) => (
          <button
            type="button"
            key={id}
            aria-label={name}
            aria-pressed={value === `character-${id}`}
            onClick={() => onChange(`character-${id}`)}
          >
            <TeamAvatar avatar={`character-${id}`} />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
