export const teamAvatars = Array.from(
  { length: 24 },
  (_, i) => `face-${String(i + 1).padStart(2, "0")}`,
);

export function TeamAvatar({
  avatar,
  name = "",
}: {
  avatar?: string;
  name?: string;
}) {
  const safe = avatar && teamAvatars.includes(avatar) ? avatar : "face-01";
  return (
    <img
      className="team-avatar"
      src={`/avatars/${safe}.svg`}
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
        {teamAvatars.map((avatar, i) => (
          <button
            type="button"
            key={avatar}
            aria-label={`Character ${i + 1}`}
            aria-pressed={value === avatar}
            onClick={() => onChange(avatar)}
          >
            <TeamAvatar avatar={avatar} />
          </button>
        ))}
      </div>
      <small>
        Characters by Davis Uche ·{" "}
        <a
          href="https://www.dicebear.com/styles/fun-emoji/"
          target="_blank"
          rel="noreferrer"
        >
          Fun Emoji
        </a>{" "}
        · CC BY 4.0
      </small>
    </fieldset>
  );
}
